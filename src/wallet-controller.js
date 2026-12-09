export class WalletController {
  constructor(service) {
    this.service = service;
  }

  list = async (req, res) => {
    res.json(await this.service.list());
  };

  get = async (req, res) => {
    res.json(await this.service.get(req.params.id));
  };

  history = async (req, res) => {
    res.json(await this.service.history(req.params.id, req.query));
  };

  deposit = async (req, res) => {
    res.json(await this.service.deposit(
      req.params.id, req.body?.amountPaise, req.get('Idempotency-Key')
    ));
  };

  transfer = async (req, res) => {
    res.json(await this.service.transfer(
      req.params.id, req.body?.toId, req.body?.amountPaise, req.get('Idempotency-Key')
    ));
  };
}
