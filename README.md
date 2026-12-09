# Ripple · Digital Wallet

A local INR wallet built with Express 5, PostgreSQL and vanilla JavaScript. Switch between three demo users to add money, pay another wallet and inspect both sides of the payment.

## Run locally

Use Node.js 24, npm and Docker Compose. Run commands from the repository root.

**Terminal 1** — keep this running, especially when Docker runs inside WSL.

```sh
docker compose up
```

From PowerShell with Docker installed in WSL, use `wsl.exe docker compose up`. Wait for PostgreSQL to accept connections.

**Terminal 2** — PowerShell or a shell with Node installed.

```sh
npm ci
npm run migrate
npm test
npm start
```

Open [the wallet](http://127.0.0.1:3000). Add ₹500 to Asha, send ₹125.50 to Rohan, then switch to Rohan. Starting from zero, the balances should be ₹374.50 and ₹125.50. Both histories show the transfer.

The default database is `postgres://wallet:wallet@127.0.0.1:55432/wallet`. Compose persists it in a named volume. Set `DATABASE_URL` and `PORT` in the shell to override defaults. The migration runner applies new SQL files in filename order and records them in the same transaction. Tests create and drop a separate schema per case, requiring CREATE privilege on the database.

**Demo scope** — account selection simulates identity and deposits simulate bank credits. A shop can receive a transfer like any other wallet. Anyone with API access can operate every account. Use only fictional data in a dedicated demo database.

## Deploy to Render with Neon

1. Push the workflow to GitHub and check that **Wallet CI** passes under Actions. It tests pushes to main and pull requests targeting main against disposable PostgreSQL. No Neon credentials belong in GitHub.
2. Create a dedicated Neon project. In **Connect**, select the database and owner role, turn pooling off and copy the direct connection string including its SSL parameters. Choose a region close to the Render service.
3. In Render, create a **Web Service** through the linked GitHub account. Select this repository, branch `main`, runtime **Node**, and leave the root directory blank.
4. Set build command `npm ci --omit=dev` and start command `npm run migrate && npm start`. Add `NODE_VERSION=24.19.0` and set `DATABASE_URL` to the Neon URL in Render's environment settings. Render supplies PORT and RENDER automatically.
5. Set **Auto-Deploy → After CI Checks Pass** in the service settings. Create the service and check its logs. Open `/api/wallets` on the service URL to verify database access, then open the root page.

For future pushes to main, GitHub runs the checks and Render handles deployment. Pull requests only run tests. Startup applies pending migrations before serving requests. Keep schema changes compatible with the previous release because a code rollback does not undo migrations. Existing demo balances and history persist across releases.

## HTTP API

All paths start with `/api/wallets`. Money uses integer paise encoded as decimal strings to preserve PostgreSQL BIGINT precision. Wallet IDs are numbers. Transaction IDs are strings.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/` | List wallets with balances |
| GET | `/:id` | Fetch one wallet |
| GET | `/:id/history?limit=20&offset=0` | Newest first, up to 100 per page |
| POST | `/:id/deposits` | Add money from the simulated bank |
| POST | `/:id/transfers` | Pay another wallet |

Example with curl in a POSIX shell (server running):

```sh
curl http://127.0.0.1:3000/api/wallets/1/deposits -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-credit-1' -d '{"amountPaise":"50000"}'
curl http://127.0.0.1:3000/api/wallets/1/transfers -H 'Content-Type: application/json' -H 'Idempotency-Key: demo-payment-1' -d '{"toId":2,"amountPaise":"12550"}'
```

Both writes return HTTP 200 with `id`, `fromId`, `toId`, `amountPaise` and `createdAt`. A null sender denotes a deposit. Generate a fresh globally unique key per intended operation. Repeat the same key and payload after a timeout to get the original result. A different payload under a committed key returns 409. Failed transactions release the key.

Errors use `{"error":{"code":"INSUFFICIENT_FUNDS","message":"Insufficient funds."}}`. Invalid inputs return 400, missing wallets 404, and balance or key conflicts 409.

## Design note for 10 million users and 2,000 peak payments per second

These are design targets. The integration tests exercise correctness under contention and do not establish production throughput.

- Run stateless Express instances behind a load balancer. Authenticate the caller, derive the sender from their identity and accept deposits only from verified bank events with unique references.
- Start with one PostgreSQL write primary and bounded connection pools. Load-test at 2,000 payments per second with skewed traffic to popular shops. Measure lock waits, commit latency and pool saturation before sizing the deployment.
- Keep each debit, credit and ledger insert in one short transaction. Acquire wallet locks in ID order. Keep bank calls and notification delivery outside the lock window.
- Persist idempotency keys with the payment and compare the original payload on retries. Scope keys to authenticated clients in production. Retain a searchable key registry if older payments are archived.
- Serve current balances from the primary. Use indexed cursor pagination for deep histories and replicas for reports that tolerate lag. Monitor heavily used merchant wallets where writes serialize.
- Reconcile balances against ledger movements and deposits against bank settlements daily. Alert on discrepancies, maintain a synchronous standby and rehearse point-in-time recovery.

See [architecture and transaction walkthrough](docs/architecture.md) for implementation details and a reconciliation query.
