import { createApp } from './app.js';
import { createPool } from './db.js';

const pool = createPool();
const port = Number(process.env.PORT || 3000);
createApp(pool).listen(port, '127.0.0.1', () => {
  console.log(`Wallet running at http://127.0.0.1:${port}`);
});
