import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { OperationService } from '../OperationService.ts';
import { requireUser } from '../AuthGuard.ts';
import { parse } from './validation.ts';

const operationId = z.uuid('This must be a UUID.').toLowerCase();
const fundingSchema = z.object({
  operationId,
  amount: z.string().regex(/^\d{1,5}\.\d{2}$/, 'Use an amount such as 100.00.')
    .refine((value) => Number(value) >= 1 && Number(value) <= 10_000, 'Enter 1.00 to 10000.00 PLN.'),
});

export class OperationController {
  constructor(private readonly operations: OperationService) {}

  fund: RequestHandler = async (req, res) => {
    const { created, outcome } = await this.operations.fund(requireUser(req).id, parse(fundingSchema, req.body));
    res.status(created ? 201 : 200).json(outcome);
  };
  outcome: RequestHandler = async (req, res) => {
    res.json(await this.operations.outcome(requireUser(req).id, parse(operationId, req.params.operationId)));
  };
}
