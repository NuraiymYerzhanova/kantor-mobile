import type { RequestHandler } from 'express';
import { z } from 'zod';
import type { RateService } from '../RateService.ts';
import { parse } from './validation.ts';

export const FOREIGN_CURRENCIES =
  ['USD', 'EUR', 'GBP', 'CHF', 'CZK', 'DKK', 'NOK', 'SEK', 'CAD', 'AUD', 'HUF', 'JPY'] as const;
const FIRST_DATE = '2002-01-02'; // start of the NBP archive
const MAX_DAYS = 93; // NBP limit for one request
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date());

const historySchema = z.object({
  code: z.enum(FOREIGN_CURRENCIES, 'This currency is not offered.'),
  from: z.iso.date('Use the form YYYY-MM-DD.'),
  to: z.iso.date('Use the form YYYY-MM-DD.'),
}).superRefine(({ from, to }, context) => {
  const fail = (message: string) => context.addIssue({ code: 'custom', message });
  if (from > to) fail('The start date must not be after the end date.');
  else if (from < FIRST_DATE) fail(`Rates start on ${FIRST_DATE}.`);
  else if (to > today()) fail('The end date must not be in the future.');
  else if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > MAX_DAYS) fail(`Choose ${MAX_DAYS} days or fewer.`);
});

export class RateController {
  constructor(private readonly rates: RateService) {}

  current: RequestHandler = async (_req, res) => {
    res.json(await this.rates.current());
  };
  history: RequestHandler = async (req, res) => {
    const { code, from, to } = parse(historySchema, { ...req.query, code: req.params.code });
    res.json(await this.rates.history(code, from, to));
  };
}
