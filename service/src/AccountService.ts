import type { Database, Row } from './Database.ts';

export const toTransaction = (row: Row) => ({
  id: row.id, operationId: row.operation_id, type: row.type, currency: row.currency_code,
  amount: row.amount, plnAmount: row.pln_amount, appliedRate: row.applied_rate,
  accountVersion: Number(row.account_version), createdAt: new Date(row.created_at).toISOString(),
});

/** Reads the signed-in user's own data. The account version tells the app which copy is newer. */
export class AccountService {
  constructor(private readonly db: Database) {}

  async wallets(userId: string) {
    // One statement, so the version and the balances always belong together.
    const rows = await this.db.query(
      `SELECT u.account_version, w.currency_code, w.balance, now() AS as_of
       FROM users u JOIN wallets w ON w.user_id = u.id WHERE u.id = $1
       ORDER BY w.currency_code <> 'PLN', w.currency_code`, [userId]);
    return {
      accountVersion: Number(rows[0]!.account_version),
      asOf: new Date(rows[0]!.as_of).toISOString(),
      wallets: rows.map((row) => ({ currency: row.currency_code, balance: row.balance })),
    };
  }

  async transactions(userId: string, page: { limit: number; beforeVersion?: number }) {
    const rows = await this.db.query(
      `SELECT u.account_version AS current_version, now() AS as_of, t.*
       FROM users u LEFT JOIN LATERAL (
         SELECT * FROM transactions WHERE user_id = u.id AND ($2::bigint IS NULL OR account_version < $2)
         ORDER BY account_version DESC LIMIT $3) t ON true
       WHERE u.id = $1 ORDER BY t.account_version DESC`,
      [userId, page.beforeVersion ?? null, page.limit]);
    return {
      accountVersion: Number(rows[0]!.current_version),
      asOf: new Date(rows[0]!.as_of).toISOString(),
      transactions: rows.filter((row) => row.id).map(toTransaction),
    };
  }
}
