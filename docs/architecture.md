# How a payment works

The server creates a PostgreSQL pool. In [app.js](../src/app.js), createApp constructs the repository, passes it into the service, then passes the service into the controller. Express routes call the controller. Tests use the same factory with a separate database schema.

| Layer | Responsibility |
| --- | --- |
| Controller | Read URL, body and headers, then return JSON |
| Service | Validate IDs, amount, key, pagination and recipient |
| Repository | Execute parameterized SQL and own the database transaction |
| Error middleware | Map AppError codes to HTTP responses and hide unexpected error details |

## A transfer and its retry

1. The browser converts rupees to integer paise and saves the request with a UUID in session storage before sending it.
2. The repository checks out one connection and begins a transaction. A transaction-scoped advisory lock on the key hash makes concurrent copies wait. The full key is compared, so a hash collision only causes extra waiting.
3. Under PostgreSQL's default Read Committed isolation, the next statement sees a previous caller's commit. A matching request returns the saved transaction, even if the sender now has no money. Changed details return KEY_CONFLICT.
4. For a new payment, SELECT FOR UPDATE locks both wallets in ascending ID order. Opposite transfers acquire locks in the same order. The repository checks the locked balances using BigInt before debiting and crediting. A database constraint also rejects negative balances.
5. One immutable transfer row captures both parties and the amount. A deposit uses a null source. The unique key, transaction row and balance changes commit together. An error rolls the transaction back and the connection returns to the pool.

An unknown network outcome can be retried in the same browser tab. A fresh key means a new payment. A rejected request leaves no ledger entry, so retrying it later can succeed if conditions change.

## Reconciliation

The demo starts all wallets at zero. Each incoming payment adds its amount, and each outgoing payment subtracts it. Run this query in PostgreSQL to find discrepancies. A consistent database returns zero rows.

```sql
WITH movements AS (
  SELECT to_id AS wallet_id, amount_paise AS delta FROM transactions
  UNION ALL
  SELECT from_id, -amount_paise FROM transactions WHERE from_id IS NOT NULL
)
SELECT w.id, w.balance_paise, COALESCE(SUM(m.delta), 0) AS expected
FROM wallets w LEFT JOIN movements m ON m.wallet_id = w.id
GROUP BY w.id
HAVING w.balance_paise <> COALESCE(SUM(m.delta), 0);
```

The ledger trigger rejects row updates and deletes. In production the runtime role should also lack schema ownership and TRUNCATE privileges. Corrections should create compensating transactions.
