// The network-failure scenarios S1 to S15 of the M1 report.
// Real parts: the app logic (src/core), the web service, the database and SQLite.
// The connection is damaged on purpose by service/tools/BadNetwork.ts. NBP is a stand-in with invented rates.
// Waiting times are the app's own, divided by 10. Run: npm run network-test (after npm install in ../service)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';
import { createApp } from '../../service/src/app.ts';
import { Database } from '../../service/src/Database.ts';
import { NbpClient } from '../../service/src/NbpClient.ts';
import { BadNetwork } from '../../service/tools/BadNetwork.ts';
import { TIMES, wait } from '../src/core/ApiClient.ts';
import { AppCore } from '../src/core/AppCore.ts';
import { PATHS } from '../src/core/DataRepository.ts';
import { LocalStore, type SqlDatabase } from '../src/core/LocalStore.ts';
import type { ChangeRequest, Rates, Transactions, Wallets } from '../src/core/types.ts';

const SPEED = 10;
const fast = (ms: number) => ms / SPEED;
const times = {
  readTimeout: fast(TIMES.readTimeout), changeTimeout: fast(TIMES.changeTimeout), healthTimeout: fast(TIMES.healthTimeout),
  retryDelays: TIMES.retryDelays.map(fast), outcomeChecks: TIMES.outcomeChecks.map(fast), offlineCheck: fast(TIMES.offlineCheck),
};
const seconds = (from: number) => `${(((performance.now() - from) * SPEED) / 1000).toFixed(1)} s`;

let nbpRate = 4.312, nbpDate = '2026-01-08', nbpWorks = true;
const nbp = createServer((_req, res) => {
  res.writeHead(nbpWorks ? 200 : 500).end(JSON.stringify([{ table: 'C', no: `TEST ${nbpDate}`, tradingDate: nbpDate, effectiveDate: nbpDate,
    rates: [{ currency: 'euro', code: 'EUR', bid: nbpRate - 0.08, ask: nbpRate }] }]));
});
let db: Database, api: Server, network: BadNetwork, baseUrl: string, checkNbp: () => Promise<boolean>;
const cores: AppCore[] = [];
const rows: string[][] = [];
const DEFECTS: Record<string, string> = { S3: 'D2', S11: 'D5', S14: 'D4, D6', S16: 'D3' };
let serverChecked = false;

before(async () => {
  const listen = (server: Server) => new Promise<number>((done) => server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));
  db = await Database.open({});
  const created = createApp({ db, nbp: new NbpClient(`http://127.0.0.1:${await listen(nbp)}`, 1000) });
  checkNbp = () => created.rateService.refresh();
  await checkNbp();
  api = createServer(created.app);
  network = new BadNetwork(await listen(api), SPEED);
  baseUrl = `http://127.0.0.1:${await network.listen(0, '127.0.0.1')}/api/v1`;
});
after(async () => {
  for (const core of cores) core.monitor.stop();
  network.close(); api.close(); api.closeAllConnections(); nbp.close(); nbp.closeAllConnections();
  await db.close();
  const table = ['| ID | Scenario | Expected result | Observed result | Evidence | Defect | Passed |', '|---|---|---|---|---|---|---|', ...rows.map((row) => `| ${row.join(' | ')} |`)].join('\n');
  mkdirSync(new URL('../../docs/m3/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../../docs/m3/network-test-results.md', import.meta.url),
    `# Network test results\n\nEvidence: the messages that the BadNetwork tool recorded, and the database query that checked the server's own records. Defect: see docs/m3/M3_Resilience.md.\n\nWritten by \`npm run network-test\` on ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC. Times are converted to the real waiting times of the app.\n\n${table}\n`);
  console.log(`\n${table}\n`);
});

/** Runs one scenario and writes its row of the test matrix, whether it passes or not. */
function scenario(id: string, name: string, expected: string, run: () => Promise<string>) {
  test(`${id} ${name}`, async () => {
    network.mode = 'normal';
    network.log.length = 0;
    serverChecked = false;
    const evidence = () => {
      const seen = network.log.filter((line) => !line.startsWith('OPTIONS') && /trades|fundings|operations|wallets|503|LOST|blocked/.test(line))
        .map((line) => line.replace(/[0-9a-f-]{36}/g, 'ID').replace('/api/v1', ''));
      const unique = [...new Set(seen)].slice(0, 4);
      return [unique.length ? `Network log: ${unique.join('; ')}` : 'No change reached the network',
        serverChecked ? 'Server database checked' : 'App state checked'].join('. ');
    };
    try {
      const observed = await run();
      rows.push([id, name, expected, observed, evidence(), DEFECTS[id] ?? '-', 'Yes']);
    } catch (error) {
      rows.push([id, name, expected, `FAILED: ${(error as Error).message.split('\n')[0]}`, evidence(), DEFECTS[id] ?? '-', 'No']);
      throw error;
    }
  });
}

/** One phone: its SQLite file and its token survive when the app is closed. */
class Phone {
  private readonly file = new DatabaseSync(':memory:');
  private token: string | null = null;
  core!: AppCore;
  constructor() { this.startApp(); }

  startApp(): AppCore {
    const file = this.file;
    const sql: SqlDatabase = {
      execAsync: async (text) => file.exec(text),
      runAsync: async (text, ...params) => file.prepare(text).run(...params),
      getFirstAsync: async (text, ...params) => (file.prepare(text).get(...params) as any) ?? null,
    };
    this.core = new AppCore({
      baseUrl, times, newId: randomUUID, store: new LocalStore(Promise.resolve(sql)),
      tokens: { read: async () => this.token, save: async (value) => { this.token = value; }, clear: async () => { this.token = null; } },
    });
    cores.push(this.core);
    return this.core;
  }
  /** The app is closed: its memory is gone, the phone's storage stays. */
  kill(): void { this.core.monitor.stop(); this.core.operations.stop(); this.core.data.forget(); }
}
async function signedIn(pln = '1000.00') {
  const phone = new Phone();
  const email = `${randomUUID()}@example.test`;
  await phone.core.register(email, 'a long password', 'Test');
  await phone.core.operations.submit({ type: 'FUND', amount: pln });
  await refreshAll(phone.core);
  phone.core.operations.result.set(null);
  network.log.length = 0;
  return { phone, core: phone.core, email, userId: phone.core.user.get()!.id };
}
const refreshAll = (core: AppCore) => Promise.all(Object.values(PATHS).map((path) => core.data.refresh(path)));
const balances = (core: AppCore) => core.data.watch<Wallets>(PATHS.wallets).get()!.data.wallets.map((w) => `${w.balance} ${w.currency}`).join(', ');
const buy = (core: AppCore, amount = '100.00'): ChangeRequest => ({
  type: 'BUY', currency: 'EUR', amount, rateId: core.data.watch<Rates>(PATHS.rates).get()!.data.rates[0]!.rateId,
});
const until = async (what: string, check: () => boolean, limitMs = 5000) => {
  const start = performance.now();
  while (!check()) { if (performance.now() - start > limitMs) throw new Error(`waited too long for: ${what}`); await wait(5); }
};
/** What the SERVER recorded. The only accepted proof. */
async function server(userId: string) {
  serverChecked = true;
  const wallets = await db.query(`SELECT currency_code c, balance b FROM wallets WHERE user_id = $1 ORDER BY currency_code <> 'PLN', c`, [userId]);
  const [trades] = await db.query(`SELECT count(*) n FROM transactions WHERE user_id = $1 AND type <> 'FUND'`, [userId]);
  return { balances: wallets.map((w) => `${w.b} ${w.c}`).join(', '), trades: Number(trades!.n) };
}
const sent = (text: string) => network.log.filter((line) => line.includes(text)).length;

scenario('S1', 'No connection before a change', 'The change is blocked and nothing is sent', async () => {
  const { core, userId } = await signedIn();
  network.mode = 'offline';
  await core.monitor.check();
  assert.equal(core.operations.blocked(), 'OFFLINE');
  await core.operations.submit(buy(core));
  assert.equal(sent('/trades'), 0);
  assert.deepEqual(await server(userId), { balances: '1000.00 PLN', trades: 0 });
  return 'Blocked with the reason OFFLINE. 0 requests sent. Server balance still 1000.00 PLN';
});

scenario('S2', 'App opened offline', 'Saved data with its date appears within 3 s', async () => {
  const { phone } = await signedIn();
  phone.kill();
  network.mode = 'offline';
  const start = performance.now();
  const core = phone.startApp();
  await core.open();
  const saved = await core.data.load<Wallets>(PATHS.wallets);
  const real = performance.now() - start;
  assert.equal(core.user.get()?.displayName, 'Test');
  assert.equal(balances(core), '1000.00 PLN');
  assert.ok(saved!.fetchedAt > 0 && real < 3000);
  return `Signed in, 1000.00 PLN shown with its date after ${Math.ceil(real)} ms, without the network`;
});

scenario('S3', 'Reply lost after the server saved the change', 'Shown as unconfirmed, then the stored outcome. One transaction', async () => {
  const { core, userId } = await signedIn();
  network.mode = 'lose-reply';
  const start = performance.now();
  const done = core.operations.submit(buy(core));
  await until('unconfirmed', () => core.operations.pending.get()?.state === 'UNCONFIRMED');
  assert.equal(core.operations.result.get(), null); // no success is claimed
  assert.equal((await server(userId)).trades, 1); // yet the server has already done it
  await done;
  assert.equal(core.operations.result.get()?.kind, 'COMPLETED');
  assert.equal(sent('POST /api/v1/trades'), 1);
  assert.deepEqual(await server(userId), { balances: '568.80 PLN, 100.00 EUR', trades: 1 });
  return `Unconfirmed first, COMPLETED after ${seconds(start)}. The trade was sent once. Server: 568.80 PLN, 100.00 EUR, 1 trade`;
});

scenario('S4', 'Connection lost before the server received the change', 'Outcome check says 404, the same ID is sent again. One transaction', async () => {
  const { core, userId } = await signedIn();
  network.mode = 'lose-request';
  await core.operations.submit(buy(core));
  assert.equal(core.operations.result.get()?.kind, 'COMPLETED');
  assert.equal(sent('LOST before'), 1);
  assert.equal(sent('-> 404'), 1);
  assert.equal(sent('POST /api/v1/trades -> 201'), 1);
  assert.deepEqual(await server(userId), { balances: '568.80 PLN, 100.00 EUR', trades: 1 });
  return 'Request lost, 404 received, same ID sent again, 201. Server: 1 trade';
});

scenario('S5', 'Read timeout', 'At most 3 attempts. The saved copy stays on the screen', async () => {
  const { core } = await signedIn();
  const real = network['pass'];
  let attempts = 0;
  network['pass'] = async function (req, res) { if (req.url!.endsWith('/wallets')) { attempts++; return; } return real.call(network, req, res); };
  const start = performance.now();
  await assert.rejects(core.data.refresh(PATHS.wallets), /too long/);
  const waited = performance.now() - start;
  network['pass'] = real;
  assert.equal(attempts, 3);
  assert.equal(balances(core), '1000.00 PLN');
  assert.ok(waited * SPEED < 20_000);
  return `3 attempts, gave up after ${((waited * SPEED) / 1000).toFixed(1)} s. The copy with 1000.00 PLN stayed`;
});

scenario('S6', 'Slow reply (3 s read, 8 s change)', 'The result arrives. No timeout and no repeated request', async () => {
  const { core, userId } = await signedIn();
  network.mode = 'slow';
  const read = performance.now();
  await core.data.refresh(PATHS.wallets);
  const readTime = seconds(read);
  const change = performance.now();
  await core.operations.submit(buy(core));
  const changeTime = seconds(change);
  assert.equal(core.operations.result.get()?.kind, 'COMPLETED');
  assert.equal(sent('/trades'), 1);
  assert.equal((await server(userId)).trades, 1);
  return `Read finished after ${readTime}, change after ${changeTime}. Each was sent once`;
});

scenario('S7', 'First read fails, second succeeds', 'New data without an error message', async () => {
  const { core } = await signedIn();
  network.mode = 'reject';
  await core.data.refresh(PATHS.wallets);
  assert.deepEqual([sent('with 503'), sent('/wallets -> 200')], [1, 1]);
  return 'First answer 503, second attempt 200. No error reached the user';
});

scenario('S8', 'Same change sent 10 times with one ID', 'One transaction. One 201 and nine 200 answers', async () => {
  const { core, userId } = await signedIn();
  const { type, ...rest } = buy(core) as Extract<ChangeRequest, { type: 'BUY' | 'SELL' }>;
  const body = { ...rest, side: type, operationId: randomUUID() };
  await Promise.all(Array.from({ length: 10 }, () => core.api.post('/trades', body)));
  assert.deepEqual([sent('/trades -> 201'), sent('/trades -> 200')], [1, 9]);
  assert.deepEqual(await server(userId), { balances: '568.80 PLN, 100.00 EUR', trades: 1 });
  return '1 × 201 and 9 × 200. Server: 568.80 PLN, 100.00 EUR, 1 trade';
});

scenario('S9', 'Same ID with different content', 'Refused with 422. Nothing changes', async () => {
  const { core, userId } = await signedIn();
  const { type, ...rest } = buy(core) as Extract<ChangeRequest, { type: 'BUY' | 'SELL' }>;
  const body = { ...rest, side: type, operationId: randomUUID() };
  await core.api.post('/trades', body);
  await assert.rejects(core.api.post('/trades', { ...body, amount: '5.00' }), { status: 422 });
  assert.equal((await server(userId)).trades, 1);
  return '422 OPERATION_ID_REUSED. Server: still 1 trade';
});

scenario('S10', 'Two devices spend the same balance at the same time', 'One success, one rejection. The balance is not negative', async () => {
  const { core, email, userId } = await signedIn('500.00');
  const second = new Phone().core;
  await second.login(email, 'a long password');
  await refreshAll(second);
  await Promise.all([core.operations.submit(buy(core)), second.operations.submit(buy(second))]);
  const results = [core, second].map((c) => c.operations.result.get()).map((r) => (r?.kind === 'REJECTED' ? r.outcome.rejectCode : r?.kind));
  assert.deepEqual(results.sort(), ['COMPLETED', 'INSUFFICIENT_FUNDS']);
  assert.deepEqual(await server(userId), { balances: '68.80 PLN, 100.00 EUR', trades: 1 });
  return 'One COMPLETED, one INSUFFICIENT_FUNDS. Server: 68.80 PLN, 100.00 EUR';
});

scenario('S11', 'Connection returns', 'Phone and server show the same data within 10 s', async () => {
  const { core, userId } = await signedIn();
  network.mode = 'offline';
  await core.monitor.check();
  await db.query(`UPDATE wallets SET balance = 777 WHERE user_id = $1`, [userId]); // changed elsewhere meanwhile
  await db.query(`UPDATE users SET account_version = account_version + 1 WHERE id = $1`, [userId]);
  assert.equal(balances(core), '1000.00 PLN');
  network.mode = 'normal';
  const start = performance.now();
  await until('new balance', () => balances(core) === '777.00 PLN');
  const time = seconds(start);
  await until('end of synchronisation', () => core.sync.state.get() === 'DONE');
  assert.ok((performance.now() - start) * SPEED < 10_000);
  return `The app noticed by itself. New balance after ${time}, synchronisation finished after ${seconds(start)}`;
});

scenario('S12', 'App closed while a change is unconfirmed', 'The saved ID leads to the final outcome after the restart', async () => {
  const { phone, core, userId } = await signedIn();
  network.mode = 'lose-reply';
  void core.operations.submit(buy(core));
  await until('the change to reach the server', () => sent('REPLY WAS LOST') === 1);
  phone.kill();
  const again = phone.startApp();
  await again.open();
  assert.equal(again.operations.blocked(), 'UNCONFIRMED');
  await until('final result', () => again.operations.result.get() !== null);
  assert.equal(again.operations.result.get()?.kind, 'COMPLETED');
  assert.equal(sent('POST /api/v1/trades'), 1);
  assert.equal((await server(userId)).trades, 1);
  return 'After the restart: UNCONFIRMED, then COMPLETED. Not sent again. Server: 1 trade';
});

scenario('S13', 'Older reply arrives after a newer one', 'The newer balance stays', async () => {
  const { core } = await signedIn();
  const real = core.api.get;
  const old = await core.api.get<Wallets>(PATHS.wallets);
  await core.operations.submit(buy(core));
  await core.data.refresh(PATHS.wallets);
  core.api.get = (async () => old) as typeof real; // the delayed answer from before the purchase
  await core.data.refresh(PATHS.wallets);
  core.api.get = real;
  assert.equal(balances(core), '568.80 PLN, 100.00 EUR');
  const newer = core.data.watch<Wallets>(PATHS.wallets).get()!.accountVersion!;
  return `Old answer (version ${old.accountVersion}) ignored, version ${newer} kept: 568.80 PLN`;
});

scenario('S14', 'NBP unavailable', 'Stored rates stay readable. Trading stops after 24 hours without a check', async () => {
  const { core, userId } = await signedIn();
  nbpWorks = false;
  assert.equal(await checkNbp(), false);
  const rates = await core.data.refresh<Rates>(PATHS.rates);
  assert.equal(rates.data.tradable, true);
  await db.query(`UPDATE rate_syncs SET finished_at = now() - interval '25 hours'`);
  assert.equal((await core.data.refresh<Rates>(PATHS.rates)).data.tradable, false);
  await core.operations.submit(buy(core));
  assert.equal(core.operations.result.get()?.kind, 'REFUSED');
  assert.equal((await server(userId)).trades, 0);
  nbpWorks = true;
  await checkNbp();
  return `Rates of ${rates.data.effectiveDate} still shown. After 25 hours the trade was refused. Server: 0 trades`;
});

scenario('S15', 'Rate changes before the user confirms', 'Rejected with RATE_CHANGED. The user must confirm the new rate', async () => {
  const { core, userId } = await signedIn();
  const request = buy(core);
  nbpRate = 4.4; nbpDate = '2026-01-09';
  await checkNbp();
  await core.operations.submit(request);
  const result = core.operations.result.get();
  assert.equal(result?.kind === 'REJECTED' && result.outcome.rejectCode, 'RATE_CHANGED');
  assert.deepEqual(await server(userId), { balances: '1000.00 PLN', trades: 0 });
  await core.data.refresh(PATHS.rates);
  await core.operations.submit(buy(core));
  assert.equal((await server(userId)).balances, '560.00 PLN, 100.00 EUR');
  return 'RATE_CHANGED, balance unchanged. After a new confirmation: bought at 4.4000';
});

scenario('S16', 'Long outage while a change is unconfirmed', 'Stays unconfirmed, new changes are blocked, settled after reconnection', async () => {
  const { core, userId } = await signedIn(); // the rate is 4.4000 since S15, so 100 EUR cost 440.00 PLN
  network.mode = 'lose-reply';
  const first = core.operations.submit(buy(core));
  await until('the change to reach the server', () => sent('REPLY WAS LOST') === 1);
  network.mode = 'offline';
  await first; // every outcome check fails
  assert.equal(core.operations.blocked(), 'UNCONFIRMED');
  await core.operations.submit({ type: 'FUND', amount: '5.00' });
  assert.equal(sent('/fundings'), 0);
  network.mode = 'normal';
  await until('final result', () => core.operations.result.get() !== null);
  await until('synchronised balance', () => balances(core) === '560.00 PLN, 100.00 EUR');
  assert.deepEqual(await server(userId), { balances: '560.00 PLN, 100.00 EUR', trades: 1 });
  return 'Unconfirmed during the outage, second change blocked. After reconnection: COMPLETED, 1 trade';
});

scenario('S17', 'Sign-out with an unconfirmed change', 'Saved data is deleted. The outcome is found at the next sign-in', async () => {
  const { phone, core, email, userId } = await signedIn();
  network.mode = 'lose-reply';
  void core.operations.submit(buy(core));
  await until('the change to reach the server', () => sent('REPLY WAS LOST') === 1);
  await core.logout();
  core.data.userId = userId;
  assert.equal(await core.data.load(PATHS.wallets), null);
  core.data.forget();
  await phone.core.login(email, 'a long password');
  await until('final result', () => core.operations.result.get() !== null);
  assert.equal(core.operations.result.get()?.kind, 'COMPLETED');
  assert.equal((await server(userId)).trades, 1);
  const history = await core.data.refresh<Transactions>(PATHS.transactions);
  assert.equal(history.data.transactions.length, 2);
  return 'No saved data after sign-out. After sign-in: COMPLETED, 1 trade';
});
