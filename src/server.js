import { createApp } from './app.js';
import { createPool } from './db.js';

const pool = createPool();
const port = Number(process.env.PORT || 3000);
const host = process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1';
pool.on('error', error => console.error('Idle database connection failed', error.message));
createApp(pool).listen(port, host, () => {
  console.log(`Wallet running at http://${host}:${port}`);
});
