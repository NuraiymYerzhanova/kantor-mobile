import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { OperationService } from '../OperationService.ts';
import { requireUser } from '../AuthGuard.ts';
import { FOREIGN_CURRENCIES } from './RateController.ts';
import { parse } from './validation.ts';

const operationId = z.uuid('This must be a UUID.').toLowerCase();
const fundingSchema = z.object({
  operationId,
  amount: z.string().regex(/^\d{1,5}\.\d{2}$/, 'Use an amount such as 100.00.')
    .refine((value) => Number(value) >= 1 && Number(value) <= 10_000, 'Enter 1.00 to 10000.00 PLN.'),
});
const tradeSchema = z.object({
  operationId,
  side: z.enum(['BUY', 'SELL']),
  currency: z.enum(FOREIGN_CURRENCIES, 'This currency is not offered.'),
  amount: z.string().regex(/^\d{1,9}\.\d{2}$/, 'Use an amount such as 100.00.')
    .refine((value) => /[1-9]/.test(value), 'Enter an amount above zero.'),
  rateId: z.string().regex(/^\d{1,18}$/),
});

export class OperationController {
  constructor(private readonly operations: OperationService) {}

  fund: RequestHandler = async (req, res) => {
    const request = parse(fundingSchema, req.body);
    send(res, await this.operations.execute(requireUser(req).id, { ...request, type: 'FUND' }));
  };
  trade: RequestHandler = async (req, res) => {
    const { side, ...request } = parse(tradeSchema, req.body);
    send(res, await this.operations.execute(requireUser(req).id, { ...request, type: side }));
  };
  outcome: RequestHandler = async (req, res) => {
    res.json(await this.operations.outcome(requireUser(req).id, parse(operationId, req.params.operationId)));
  };
}

/** 201 done now, 200 done before, 409 rejected by a rule. */
function send(res: Parameters<RequestHandler>[1], result: Awaited<ReturnType<OperationService['execute']>>): void {
  const status = result.outcome.status === 'REJECTED' ? 409 : result.created ? 201 : 200;
  res.status(status).json(result.outcome);
}
