import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';

export function createPool(options = {}) {
  return new pg.Pool({
    connectionString: process.env.DATABASE_URL || 'postgres://wallet:wallet@127.0.0.1:55432/wallet',
    connectionTimeoutMillis: 10000,
    ...options
  });
}

export async function migrate(pool) {
  const directory = new URL('../migrations/', import.meta.url);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(44124)');
    await client.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY)');
    for (const name of (await readdir(directory)).sort()) {
      if (!name.endsWith('.sql')) continue;
      const applied = await client.query('SELECT 1 FROM migrations WHERE name = $1', [name]);
      if (applied.rowCount) continue;
      await client.query(await readFile(new URL(name, directory), 'utf8'));
      await client.query('INSERT INTO migrations VALUES ($1)', [name]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
