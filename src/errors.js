const errors = {
  INVALID_ID: [400, 'Expected a positive wallet ID.'],
  INVALID_AMOUNT: [400, 'Enter a positive amount in whole paise within the BIGINT range.'],
  INVALID_KEY: [400, 'Provide an Idempotency-Key of 1 to 128 visible ASCII characters.'],
  INVALID_PAGE: [400, 'Use a limit of 1 to 100 and a nonnegative offset.'],
  SELF_TRANSFER: [400, 'Choose a different recipient.'],
  WALLET_NOT_FOUND: [404, 'Wallet not found.'],
  KEY_CONFLICT: [409, 'This key was already used for another payment.'],
  INSUFFICIENT_FUNDS: [409, 'Insufficient funds.'],
  BALANCE_LIMIT: [409, 'Recipient balance would exceed the wallet limit.']
};

export class AppError extends Error {
  constructor(code) {
    const [status, message] = errors[code];
    super(message);
    this.code = code;
    this.status = status;
  }
}

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ error: { code: 'BAD_REQUEST', message: 'Invalid request.' } });
  }
  console.error(error);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
}
