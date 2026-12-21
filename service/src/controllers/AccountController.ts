import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { AccountService } from '../AccountService.ts';
import { requireUser } from '../AuthGuard.ts';
import { parse } from './validation.ts';

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  beforeVersion: z.coerce.number().int().min(1).optional(),
});

export class AccountController {
  constructor(private readonly accounts: AccountService) {}

  wallets: RequestHandler = async (req, res) => {
    res.json(await this.accounts.wallets(requireUser(req).id));
  };
  transactions: RequestHandler = async (req, res) => {
    res.json(await this.accounts.transactions(requireUser(req).id, parse(pageSchema, req.query)));
  };
}
