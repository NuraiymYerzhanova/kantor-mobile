import { createHash } from 'node:crypto';
import type { Database, Queryable } from './Database.ts';
import { toTransaction } from './AccountService.ts';
import { ApiError } from './errors.ts';

export interface FundingRequest { operationId: string; amount: string }

/**
 * The only code that changes balances. M2 supports simulated funding.
 * Buying and selling (M3) will use the same steps.
 */
export class OperationService {
  constructor(private readonly db: Database) {}

  /** Adds virtual PLN. `created` is false when this operation was already done. */
  async fund(userId: string, request: FundingRequest) {
    const requestHash = createHash('sha256')
      .update(JSON.stringify(['FUND', 'PLN', request.amount])).digest('hex');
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
      // 3. Save the outcome, the balance, the new version and the transaction together.
      await tx.query(
        `INSERT INTO operations (user_id, operation_id, request_hash, type, status)
         VALUES ($1, $2, $3, 'FUND', 'COMPLETED')`, [userId, request.operationId, requestHash]);
      await tx.query(
        `UPDATE wallets SET balance = balance + $2::numeric, updated_at = now()
         WHERE user_id = $1 AND currency_code = 'PLN'`, [userId, request.amount]);
      const [user] = await tx.query(
        'UPDATE users SET account_version = account_version + 1 WHERE id = $1 RETURNING account_version', [userId]);
      await tx.query(
        `INSERT INTO transactions (user_id, operation_id, type, currency_code, amount, pln_amount, account_version)
         VALUES ($1, $2, 'FUND', 'PLN', $3, $3, $4)`,
        [userId, request.operationId, request.amount, user!.account_version]);
      return { created: true, outcome: (await this.find(tx, userId, request.operationId))! };
    });
  }

  async outcome(userId: string, operationId: string) {
    const outcome = await this.find(this.db, userId, operationId);
    if (!outcome) throw new ApiError(404, 'OPERATION_NOT_FOUND', 'The service has no operation with this ID.');
    return outcome;
  }

  private async find(db: Queryable, userId: string, operationId: string) {
    const [row] = await db.query(
      `SELECT t.*, o.operation_id, o.status, o.reject_code FROM operations o
       LEFT JOIN transactions t ON t.user_id = o.user_id AND t.operation_id = o.operation_id
       WHERE o.user_id = $1 AND o.operation_id = $2`, [userId, operationId]);
    return row && {
      operationId, status: row.status, rejectCode: row.reject_code,
      transaction: row.id ? toTransaction({ ...row, operation_id: operationId }) : null,
    };
  }
}
