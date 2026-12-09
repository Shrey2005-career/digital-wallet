import { AppError } from './errors.js';

const walletFields = 'id, name, balance_paise AS "balancePaise"';
const transactionFields = `id, from_id AS "fromId", to_id AS "toId",
  amount_paise AS "amountPaise", created_at AS "createdAt"`;

export class WalletRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async list() {
    const result = await this.pool.query(`SELECT ${walletFields} FROM wallets ORDER BY id`);
    return result.rows;
  }

  async get(id) {
    const result = await this.pool.query(
      `SELECT ${walletFields} FROM wallets WHERE id = $1`, [id]
    );
    if (!result.rowCount) throw new AppError('WALLET_NOT_FOUND');
    return result.rows[0];
  }

  async history(id, limit, offset) {
    await this.get(id);
    const result = await this.pool.query(
      `SELECT ${transactionFields} FROM transactions
       WHERE from_id = $1 OR to_id = $1
       ORDER BY id DESC LIMIT $2 OFFSET $3`,
      [id, limit, offset]
    );
    return result.rows;
  }

  async post({ fromId, toId, amountPaise, key }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Serialize retries even before a ledger row exists. Hash collisions
      // only cause waiting, since the lookup uses the complete key.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
      const { rows: [previous] } = await client.query(
        `SELECT ${transactionFields} FROM transactions WHERE idempotency_key = $1`, [key]
      );
      if (previous) {
        if (previous.fromId !== fromId || previous.toId !== toId ||
            previous.amountPaise !== amountPaise) {
          throw new AppError('KEY_CONFLICT');
        }
        await client.query('COMMIT');
        return previous;
      }

      // Opposite-direction payments must acquire locks in the same order.
      const ids = fromId === null ? [toId] : [fromId, toId];
      const { rows } = await client.query(
        'SELECT id, balance_paise FROM wallets WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE',
        [ids]
      );
      if (rows.length !== ids.length) throw new AppError('WALLET_NOT_FOUND');

      const balance = id => BigInt(rows.find(row => row.id === id).balance_paise);
      const amount = BigInt(amountPaise);
      if (fromId !== null && balance(fromId) < amount) {
        throw new AppError('INSUFFICIENT_FUNDS');
      }
      if (balance(toId) + amount > 9223372036854775807n) {
        throw new AppError('BALANCE_LIMIT');
      }

      if (fromId !== null) {
        await client.query(
          'UPDATE wallets SET balance_paise = balance_paise - $1 WHERE id = $2',
          [amountPaise, fromId]
        );
      }
      await client.query(
        'UPDATE wallets SET balance_paise = balance_paise + $1 WHERE id = $2',
        [amountPaise, toId]
      );
      const result = await client.query(
        `INSERT INTO transactions (from_id, to_id, amount_paise, idempotency_key)
         VALUES ($1, $2, $3, $4) RETURNING ${transactionFields}`,
        [fromId, toId, amountPaise, key]
      );
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
