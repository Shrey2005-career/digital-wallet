import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createTestPool } from '../src/test-db.js';

let pool, api;

beforeEach(async () => {
  pool = await createTestPool();
  api = request(createApp(pool));
});

afterEach(async () => {
  await pool?.end();
  pool = undefined;
});

function deposit(id, amountPaise, key = randomUUID()) {
  return api.post(`/api/wallets/${id}/deposits`)
    .set('Idempotency-Key', key).send({ amountPaise });
}

function transfer(fromId, toId, amountPaise, key = randomUUID()) {
  return api.post(`/api/wallets/${fromId}/transfers`)
    .set('Idempotency-Key', key).send({ toId, amountPaise });
}

async function balances() {
  const { body } = await api.get('/api/wallets').expect(200);
  return body.sort((a, b) => a.id - b.id).map(wallet => wallet.balancePaise);
}

async function history(id, query = {}) {
  const { body } = await api.get(`/api/wallets/${id}/history`).query(query).expect(200);
  return body;
}

it('records one shared transfer in both histories and pages newest first', async () => {
  const credit = await deposit(1, '1001').expect(200);
  const payment = await transfer(1, 2, '1000').expect(200);
  expect(credit.body).toMatchObject({ fromId: null, toId: 1, amountPaise: '1001' });
  expect(payment.body).toMatchObject({ fromId: 1, toId: 2, amountPaise: '1000' });
  expect(await history(1)).toEqual([payment.body, credit.body]);
  expect(await history(1, { limit: 1, offset: 1 })).toEqual([credit.body]);
  expect(await history(2)).toEqual([payment.body]);
  const wallet = await api.get('/api/wallets/1').expect(200);
  expect(wallet.body.balancePaise).toBe('1');
});

it('deduplicates deposits and rejects a reused key with a different payload', async () => {
  const key = randomUUID();
  const first = await deposit(1, '500', key).expect(200);
  const retry = await deposit(1, '500', key).expect(200);
  expect(retry.body).toEqual(first.body);
  await deposit(1, '501', key).expect(409);
  await transfer(1, 2, '500', key).expect(409);
  expect(await balances()).toEqual(['500', '0', '0']);
  expect(await history(1)).toEqual([first.body]);
});

it('executes 100 concurrent retries once even when the payment empties the wallet', async () => {
  await deposit(1, '1000').expect(200);
  const key = randomUUID();
  const replies = await Promise.all(Array.from({ length: 100 }, () =>
    transfer(1, 2, '1000', key).expect(200)));
  for (const reply of replies) expect(reply.body).toEqual(replies[0].body);
  expect(await balances()).toEqual(['0', '1000', '0']);
  expect(await history(2)).toEqual([replies[0].body]);
}, 30000);

it('allows exactly 50 of 100 concurrent ₹10 payments from ₹500', async () => {
  await deposit(1, '50000').expect(200);
  const replies = await Promise.all(Array.from({ length: 100 }, () =>
    transfer(1, 2, '1000')));
  expect(replies.filter(r => r.status === 200)).toHaveLength(50);
  expect(replies.filter(r => r.status === 409)).toHaveLength(50);
  expect(await balances()).toEqual(['0', '50000', '0']);
  const received = await history(2, { limit: 100 });
  expect(received).toHaveLength(50);
  expect(received.reduce((sum, tx) => sum + BigInt(tx.amountPaise), 0n)).toBe(50000n);
}, 30000);

it('preserves balances during simultaneous payments in opposite directions', async () => {
  await deposit(1, '100').expect(200);
  await deposit(2, '100').expect(200);
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    transfer(i % 2 + 1, 2 - i % 2, '10').expect(200)));
  expect(await balances()).toEqual(['100', '100', '0']);
}, 30000);

it('leaves no partial transfer on insufficient funds or a missing recipient', async () => {
  const credit = await deposit(1, '10').expect(200);
  await transfer(1, 2, '11').expect(409);
  await transfer(1, 999, '1').expect(404);
  await api.get('/api/wallets/999').expect(404);
  expect(await balances()).toEqual(['10', '0', '0']);
  expect(await history(1)).toEqual([credit.body]);
  expect(await history(2)).toEqual([]);
});

it('keeps amounts above the JavaScript safe integer limit exact', async () => {
  await deposit(1, '9007199254740993').expect(200);
  await transfer(1, 2, '9007199254740992').expect(200);
  expect(await balances()).toEqual(['1', '9007199254740992', '0']);
});

it('rejects invalid amounts, missing keys and self-payments', async () => {
  for (const amount of ['0', '-1', '1.5', '1e2', '9223372036854775808']) {
    const { body } = await deposit(1, amount).expect(400);
    expect(body.error).toMatchObject({ code: expect.any(String), message: expect.any(String) });
  }
  await api.post('/api/wallets/1/deposits').send({ amountPaise: '1' }).expect(400);
  await transfer(1, 1, '1').expect(400);
  expect(await balances()).toEqual(['0', '0', '0']);
});
