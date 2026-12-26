import type { Database, Queryable } from './Database.ts';
import type { NbpClient, NbpRate } from './NbpClient.ts';
import { ApiError } from './errors.ts';

const MAX_CHECK_AGE_HOURS = 24;

/** Trades are allowed only if the last successful NBP check is recent. */
export async function ratesAreRecent(db: Queryable): Promise<boolean> {
  const [row] = await db.query(
    `SELECT EXISTS (SELECT 1 FROM rate_syncs WHERE kind = 'CURRENT' AND succeeded
       AND finished_at > now() - make_interval(hours => $1)) AS recent`, [MAX_CHECK_AGE_HOURS]);
  return Boolean(row!.recent);
}

export class RateService {
  constructor(private readonly db: Database, private readonly nbp: NbpClient) {}

  /** The latest stored rates. They stay available when NBP does not answer. */
  async current() {
    const rates = await this.db.query(
      `SELECT r.id, r.currency_code, c.name, r.bid, r.ask, r.table_no, r.effective_date
       FROM exchange_rates r JOIN currencies c ON c.code = r.currency_code
       WHERE r.effective_date = (SELECT max(effective_date) FROM exchange_rates)
       ORDER BY r.currency_code`);
    if (rates.length === 0) {
      throw new ApiError(503, 'RATES_UNAVAILABLE', 'The National Bank of Poland is not available and no rates are stored yet.');
    }
    const [check] = await this.db.query(
      `SELECT finished_at FROM rate_syncs WHERE kind = 'CURRENT' AND succeeded ORDER BY id DESC LIMIT 1`);
    return {
      tableNo: rates[0]!.table_no,
      effectiveDate: rates[0]!.effective_date,
      checkedAt: new Date(check!.finished_at).toISOString(),
      tradable: await ratesAreRecent(this.db),
      rates: rates.map((row) => ({
        rateId: String(row.id), code: row.currency_code, name: row.name, bid: row.bid, ask: row.ask,
      })),
    };
  }

  async history(code: string, from: string, to: string) {
    const rates = await this.sync('HISTORY', () => this.nbp.history(code, from, to)).catch(() => {
      throw new ApiError(503, 'RATES_UNAVAILABLE', 'The National Bank of Poland is not available. Please try again later.');
    });
    return {
      code,
      rates: rates.map((rate) => ({
        effectiveDate: rate.effectiveDate, bid: rate.bid.toFixed(6), ask: rate.ask.toFixed(6),
      })),
    };
  }

  /** Asks NBP for new rates. A failure is recorded and the stored rates stay in use. */
  async refresh(): Promise<boolean> {
    try {
      await this.sync('CURRENT', () => this.nbp.currentTable());
      return true;
    } catch (error) {
      console.error('NBP check failed:', (error as Error).message);
      return false;
    }
  }

  private async sync(kind: 'CURRENT' | 'HISTORY', read: () => Promise<NbpRate[]>): Promise<NbpRate[]> {
    const [sync] = await this.db.query('INSERT INTO rate_syncs (kind) VALUES ($1) RETURNING id', [kind]);
    try {
      const rates = await read();
      await this.db.transaction(async (tx) => {
        for (const rate of rates) {
          // Currencies that the app does not offer are skipped. Past rates never become the
          // "latest" ones: only a full current table may add a newer date.
          await tx.query(
            `INSERT INTO exchange_rates (currency_code, sync_id, table_no, effective_date, bid, ask)
             SELECT code, $2, $3, $4::date, $5::numeric, $6::numeric FROM currencies
             WHERE code = $1 AND ($7 = 'CURRENT' OR $4::date <= (SELECT max(effective_date) FROM exchange_rates))
             ON CONFLICT (currency_code, effective_date) DO NOTHING`,
            [rate.code, sync!.id, rate.tableNo, rate.effectiveDate, String(rate.bid), String(rate.ask), kind]);
        }
        await tx.query('UPDATE rate_syncs SET succeeded = true, finished_at = now() WHERE id = $1', [sync!.id]);
      });
      return rates;
    } catch (error) {
      await this.db.query('UPDATE rate_syncs SET finished_at = now(), error = $2 WHERE id = $1',
        [sync!.id, String((error as Error).message).slice(0, 300)]);
      throw error;
    }
  }
}
