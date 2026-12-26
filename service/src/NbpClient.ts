import { z } from 'zod';

const tableSchema = z.array(z.object({
  no: z.string(),
  effectiveDate: z.string(),
  rates: z.array(z.object({ code: z.string(), bid: z.number().positive(), ask: z.number().positive() })),
})).min(1);
const historySchema = z.object({
  rates: z.array(z.object({
    no: z.string(), effectiveDate: z.string(), bid: z.number().positive(), ask: z.number().positive(),
  })),
});

export interface NbpRate { code: string; tableNo: string; effectiveDate: string; bid: number; ask: number }

/**
 * The only code that talks to the National Bank of Poland.
 * It waits less than the app does (5 s), so the app gets a clear answer and not a timeout.
 */
export class NbpClient {
  constructor(private readonly baseUrl: string, private readonly timeoutMs = 4000) {}

  async currentTable(): Promise<NbpRate[]> {
    const [table] = tableSchema.parse(await this.get('/exchangerates/tables/C/'));
    return table!.rates.map((rate) => ({ ...rate, tableNo: table!.no, effectiveDate: table!.effectiveDate }));
  }

  async history(code: string, from: string, to: string): Promise<NbpRate[]> {
    const data = await this.get(`/exchangerates/rates/C/${code}/${from}/${to}/`);
    if (data === null) return []; // NBP answers 404 when it published nothing in the period
    return historySchema.parse(data).rates.map(({ no, ...rate }) => ({ ...rate, code, tableNo: no }));
  }

  private async get(path: string): Promise<unknown> {
    const response = await fetch(`${this.baseUrl}${path}?format=json`, {
      headers: { accept: 'application/json' }, signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`NBP answered ${response.status}`);
    return response.json();
  }
}
