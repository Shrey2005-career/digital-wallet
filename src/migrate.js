import { createPool, migrate } from './db.js';

const pool = createPool();
try {
  await migrate(pool);
  console.log('Database is up to date.');
} finally {
  await pool.end();
}
