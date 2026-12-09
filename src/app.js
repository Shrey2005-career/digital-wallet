import express from 'express';
import { fileURLToPath } from 'node:url';
import { WalletRepository } from './wallet-repository.js';
import { WalletService } from './wallet-service.js';
import { WalletController } from './wallet-controller.js';
import { handleError } from './errors.js';

export function createApp(pool) {
  const repository = new WalletRepository(pool);
  const service = new WalletService(repository);
  const controller = new WalletController(service);

  const app = express();
  app.use(express.static(fileURLToPath(new URL('../public/', import.meta.url))));
  app.use(express.json({ limit: '8kb' }));

  const routes = express.Router();
  routes.get('/', controller.list);
  routes.get('/:id', controller.get);
  routes.get('/:id/history', controller.history);
  routes.post('/:id/deposits', controller.deposit);
  routes.post('/:id/transfers', controller.transfer);
  app.use('/api/wallets', routes);
  app.use((req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown route.' } }));
  app.use(handleError);
  return app;
}
