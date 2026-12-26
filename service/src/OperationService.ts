import { createHash } from 'node:crypto';
import type { Database, Queryable } from './Database.ts';
import { toTransaction } from './AccountService.ts';
import { ApiError } from './errors.ts';
import { isLess, isZero, plnValue } from './MoneyCalculator.ts';
import { ratesAreRecent } from './RateService.ts';

export type ChangeRequest =
  | { operationId: string; type: 'FUND'; amount: string }
  | { operationId: string; type: 'BUY' | 'SELL'; currency: string; amount: string; rateId: string };

type RejectCode = 'INSUFFICIENT_FUNDS' | 'RATE_CHANGED' | 'AMOUNT_TOO_SMALL';
interface Plan { currency: string; pln: string; rateId: string | null; rate: string | null; reject: RejectCode | null }

/** The only code that changes balances. Every change follows the same steps in one transaction. */
export class OperationService {
  constructor(private readonly db: Database) {}

  /** `created` is false when this operation already had an outcome. */
  async execute(userId: string, request: ChangeRequest) {
    const requestHash = hashOf(request);
    return this.db.transaction(async (tx) => {
      // 1. Lock the account: changes to one account run one after another.
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      // 2. Seen before? Return the stored outcome and change nothing.
      const [earlier] = await tx.query(
        'SELECT request_hash FROM operations WHERE user_id = $1 AND operation_id = $2',
        [userId, request.operationId]);
      if (earlier) {
        if (earlier.request_hash !== requestHash) {
          throw new ApiError(422, 'OPERATION_ID_REUSED', 'This operation ID was used for a different request.');
        }
        return { created: false, outcome: (await this.find(tx, userId, request.operationId))! };
      }
      // 3. Check the rules, then save the outcome. A rejection is an outcome too.
      const plan = await this.checkRules(tx, userId, request);
      await tx.query(
        `INSERT INTO operations (user_id, operation_id, request_hash, type, status, reject_code)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [userId, request.operationId, requestHash, request.type, plan.reject ? 'REJECTED' : 'COMPLETED', plan.reject]);
      if (!plan.reject) await this.applyChange(tx, userId, request, plan);
      return { created: true, outcome: (await this.find(tx, userId, request.operationId))! };
    });
  }

  async outcome(userId: string, operationId: string) {
    const outcome = await this.find(this.db, userId, operationId);
    if (!outcome) throw new ApiError(404, 'OPERATION_NOT_FOUND', 'The service has no operation with this ID.');
    return outcome;
  }

  private async checkRules(tx: Queryable, userId: string, request: ChangeRequest): Promise<Plan> {
    if (request.type === 'FUND') {
      return { currency: 'PLN', pln: request.amount, rateId: null, rate: null, reject: null };
    }
    if (!(await ratesAreRecent(tx))) {
      // Nothing is stored, so the user can use the same operation again later.
      throw new ApiError(503, 'RATES_UNAVAILABLE', 'Trading is stopped: the rates have not been checked with NBP for 24 hours.');
    }
    const [latest] = await tx.query(
      `SELECT id, bid, ask FROM exchange_rates
       WHERE currency_code = $1 AND effective_date = (SELECT max(effective_date) FROM exchange_rates)`,
      [request.currency]);
    const reject = (code: RejectCode): Plan => ({ currency: request.currency, pln: '0', rateId: null, rate: null, reject: code });
    // The user agreed to one exact rate. A newer rate needs a new confirmation.
    if (!latest || String(latest.id) !== request.rateId) return reject('RATE_CHANGED');
    const rate: string = request.type === 'BUY' ? latest.ask : latest.bid;
    const pln = plnValue(request.amount, rate);
    if (isZero(pln)) return reject('AMOUNT_TOO_SMALL');
    const [paidIn, price] = request.type === 'BUY' ? ['PLN', pln] : [request.currency, request.amount];
    const [wallet] = await tx.query(
      'SELECT balance FROM wallets WHERE user_id = $1 AND currency_code = $2', [userId, paidIn]);
    if (isLess(wallet?.balance ?? '0.00', price!)) return reject('INSUFFICIENT_FUNDS');
    return { currency: request.currency, pln, rateId: String(latest.id), rate, reject: null };
  }

  /** Both wallets, the account version and the transaction change together or not at all. */
  private async applyChange(tx: Queryable, userId: string, request: ChangeRequest, plan: Plan): Promise<void> {
    if (request.type === 'FUND') {
      await add(tx, userId, 'PLN', request.amount);
    } else {
      const buying = request.type === 'BUY';
      await add(tx, userId, 'PLN', buying ? `-${plan.pln}` : plan.pln);
      await add(tx, userId, plan.currency, buying ? request.amount : `-${request.amount}`);
    }
    const [user] = await tx.query(
      'UPDATE users SET account_version = account_version + 1 WHERE id = $1 RETURNING account_version', [userId]);
    await tx.query(
      `INSERT INTO transactions (user_id, operation_id, type, currency_code, amount, pln_amount,
         rate_id, applied_rate, account_version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [userId, request.operationId, request.type, plan.currency, request.amount, plan.pln,
        plan.rateId, plan.rate, user!.account_version]);
  }

  private async find(db: Queryable, userId: string, operationId: string) {
    const [row] = await db.query(
      `SELECT t.*, o.operation_id, o.status, o.reject_code FROM operations o
       LEFT JOIN transactions t ON t.user_id = o.user_id AND t.operation_id = o.operation_id
       WHERE o.user_id = $1 AND o.operation_id = $2`, [userId, operationId]);
    return row && {
      operationId, status: row.status as 'COMPLETED' | 'REJECTED', rejectCode: row.reject_code as RejectCode | null,
      transaction: row.id ? toTransaction({ ...row, operation_id: operationId }) : null,
    };
  }
}

function hashOf(request: ChangeRequest): string {
  // Funding keeps the form used since M2, so operations stored earlier stay recognisable.
  const content = request.type === 'FUND'
    ? ['FUND', 'PLN', request.amount]
    : [request.type, request.currency, request.amount, request.rateId];
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

async function add(tx: Queryable, userId: string, currency: string, change: string): Promise<void> {
  await tx.query('INSERT INTO wallets (user_id, currency_code) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, currency]);
  await tx.query(
    `UPDATE wallets SET balance = balance + $3::numeric, updated_at = now()
     WHERE user_id = $1 AND currency_code = $2`, [userId, currency, change]);
}
