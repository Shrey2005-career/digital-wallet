import { AppError } from './errors.js';

function walletId(value) {
  if (!['number', 'string'].includes(typeof value) ||
      !/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) {
    throw new AppError('INVALID_ID');
  }
  return Number(value);
}

export class WalletService {
  constructor(repository) {
    this.repository = repository;
  }

  list() {
    return this.repository.list();
  }

  get(id) {
    return this.repository.get(walletId(id));
  }

  history(id, { limit = '20', offset = '0' }) {
    if (typeof limit !== 'string' || !/^[1-9]\d*$/.test(limit) || Number(limit) > 100 ||
        typeof offset !== 'string' || !/^\d+$/.test(offset) || !Number.isSafeInteger(Number(offset))) {
      throw new AppError('INVALID_PAGE');
    }
    return this.repository.history(walletId(id), Number(limit), Number(offset));
  }

  deposit(id, amount, key) {
    return this.post(null, walletId(id), amount, key);
  }

  transfer(id, recipient, amount, key) {
    return this.post(walletId(id), walletId(recipient), amount, key);
  }

  post(fromId, toId, amountPaise, key) {
    if (fromId === toId) throw new AppError('SELF_TRANSFER');
    if (!key || !/^[!-~]{1,128}$/.test(key)) throw new AppError('INVALID_KEY');
    if (typeof amountPaise !== 'string' || !/^[1-9]\d{0,18}$/.test(amountPaise) ||
        BigInt(amountPaise) > 9223372036854775807n) {
      throw new AppError('INVALID_AMOUNT');
    }
    return this.repository.post({ fromId, toId, amountPaise, key });
  }
}
