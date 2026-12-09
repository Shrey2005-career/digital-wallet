import { randomUUID } from 'node:crypto';
import { createPool, migrate } from './db.js';

export async function createTestPool() {
  const schema = 'test_' + randomUUID().replaceAll('-', '');
  const admin = createPool();
  const pool = createPool({ options: '-c search_path=' + schema });
  async function end() {
    await pool.end();
    try {
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await admin.end();
    }
  }
  try {
    await admin.query('CREATE SCHEMA ' + schema);
    await migrate(pool);
    return { query: pool.query.bind(pool), connect: pool.connect.bind(pool), end };
  } catch (error) {
    await end();
    throw error;
  }
}
