import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { Database } from '../src/Database.ts';
import { plnValue } from '../src/MoneyCalculator.ts';
import { NbpClient } from '../src/NbpClient.ts';

// A stand-in for NBP, so the tests do not need the internet. The rates are invented.
let nbpWorks = true;
const nbp = createServer((req, res) => {
  const send = (status: number, body: unknown) => res.writeHead(status).end(JSON.stringify(body));
  if (!nbpWorks) return send(500, {});
  if (req.url!.includes('/tables/C/')) {
    return send(200, [{ table: 'C', no: 'TEST-2', tradingDate: '2026-01-07', effectiveDate: '2026-01-08',
      rates: [{ currency: 'euro', code: 'EUR', bid: 4.2266, ask: 4.312 }, { currency: 'SDR', code: 'XDR', bid: 5.4, ask: 5.5 }] }]);
  }
  if (req.url!.includes('/2026-01-03/2026-01-04/')) return send(404, {});
  return send(200, { table: 'C', code: 'EUR', rates: [
    { no: 'TEST-1', tradingDate: '2026-01-06', effectiveDate: '2026-01-07', bid: 4.2, ask: 4.3 }] });
});

let api: Server, base: string, db: Database, rates: ReturnType<typeof createApp>['rateService'];
const listen = (server: Server) => new Promise<number>((done) =>
  server.listen(0, '127.0.0.1', () => done((server.address() as AddressInfo).port)));

before(async () => {
  const nbpPort = await listen(nbp);
  db = await Database.open({ url: process.env.TEST_DATABASE_URL });
  const created = createApp({ db, nbp: new NbpClient(`http://127.0.0.1:${nbpPort}`, 500) });
  rates = created.rateService;
  api = createServer(created.app);
  base = `http://127.0.0.1:${await listen(api)}/api/v1`;
});
after(async () => { api.close(); nbp.close(); await db.close(); });

async function call(method: string, path: string, options: { token?: string; body?: unknown; raw?: string } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(options.token && { authorization: `Bearer ${options.token}` }) },
    body: options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}
const password = 'correct horse battery';
async function newUser() {
  const email = `${randomUUID()}@example.test`;
  const { status, body } = await call('POST', '/auth/register', { body: { email, password, displayName: 'Test' } });
  assert.equal(status, 201);
  return { email, token: body.token as string };
}

test('registration creates an empty PLN wallet', async () => {
  const { token } = await newUser();
  const { status, body } = await call('GET', '/wallets', { token });
  assert.equal(status, 200);
  assert.deepEqual(body.wallets, [{ currency: 'PLN', balance: '0.00' }]);
  assert.equal(body.accountVersion, 0);
});

test('answers are never cached on the way', async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('etag'), null);
});

test('registration refuses bad input and a used email in any letter case', async () => {
  const bad = await call('POST', '/auth/register', { body: { email: 'x', password, displayName: 'T' } });
  assert.deepEqual([bad.status, bad.body.error.code], [400, 'VALIDATION_ERROR']);
  const short = await call('POST', '/auth/register', { body: { email: 'a@b.pl', password: 'short', displayName: 'T' } });
  assert.equal(short.status, 400);
  const { email } = await newUser();
  const again = await call('POST', '/auth/register', { body: { email: email.toUpperCase(), password, displayName: 'T' } });
  assert.deepEqual([again.status, again.body.error.code], [409, 'EMAIL_IN_USE']);
});

test('login accepts the right password only', async () => {
  const { email } = await newUser();
  assert.equal((await call('POST', '/auth/login', { body: { email, password } })).status, 200);
  const wrong = await call('POST', '/auth/login', { body: { email, password: 'wrong' } });
  const unknown = await call('POST', '/auth/login', { body: { email: 'nobody@example.test', password } });
  assert.deepEqual([wrong.status, unknown.status], [401, 401]);
  assert.deepEqual(wrong.body, unknown.body); // does not reveal which emails exist
});

test('every protected address refuses a missing, wrong, expired or ended session', async () => {
  for (const [method, path] of [['GET', '/wallets'], ['GET', '/transactions'], ['GET', '/rates'],
    ['GET', '/rates/EUR/history'], ['POST', '/fundings'], ['GET', `/operations/${randomUUID()}`], ['POST', '/auth/logout']]) {
    assert.equal((await call(method!, path!)).status, 401, path);
    assert.equal((await call(method!, path!, { token: 'wrong' })).status, 401, path);
  }
  const ended = await newUser();
  assert.equal((await call('POST', '/auth/logout', { token: ended.token })).status, 204);
  assert.equal((await call('GET', '/wallets', { token: ended.token })).status, 401);
  const expired = await newUser();
  await db.query(`UPDATE sessions SET expires_at = now() - interval '1 minute'
    WHERE user_id = (SELECT id FROM users WHERE email = $1)`, [expired.email]);
  assert.equal((await call('GET', '/wallets', { token: expired.token })).status, 401);
});

test('passwords and tokens are stored only as hashes', async () => {
  const { email, token } = await newUser();
  const [row] = await db.query(`SELECT u.password_hash, s.token_hash FROM users u
    JOIN sessions s ON s.user_id = u.id WHERE email = $1`, [email]);
  assert.match(row!.password_hash, /^\$argon2id\$/);
  assert.notEqual(row!.token_hash, token);
});

test('funding changes the balance, the version and the history together', async () => {
  const { token } = await newUser();
  const operationId = randomUUID();
  const funded = await call('POST', '/fundings', { token, body: { operationId, amount: '1000.00' } });
  assert.deepEqual([funded.status, funded.body.status, funded.body.transaction.amount], [201, 'COMPLETED', '1000.00']);
  const wallets = (await call('GET', '/wallets', { token })).body;
  assert.deepEqual([wallets.wallets[0].balance, wallets.accountVersion], ['1000.00', 1]);
  const history = (await call('GET', '/transactions', { token })).body;
  assert.deepEqual(history.transactions.map((t: any) => [t.type, t.operationId]), [['FUND', operationId]]);
});

test('the same funding sent ten times at once has one effect', async () => {
  const { token } = await newUser();
  const body = { operationId: randomUUID(), amount: '50.00' };
  const answers = await Promise.all(Array.from({ length: 10 }, () => call('POST', '/fundings', { token, body })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [...Array(9).fill(200), 201]);
  for (const answer of answers) assert.deepEqual(answer.body, answers[0]!.body);
  assert.equal((await call('GET', '/wallets', { token })).body.wallets[0].balance, '50.00');
  const other = await call('POST', '/fundings', { token, body: { ...body, amount: '60.00' } });
  assert.deepEqual([other.status, other.body.error.code], [422, 'OPERATION_ID_REUSED']);
});

test('funding refuses wrong amounts and changes nothing', async () => {
  const { token } = await newUser();
  for (const amount of ['0.99', '10000.01', '-5.00', '5', '5.001', '1e3', 5, null]) {
    assert.equal((await call('POST', '/fundings', { token, body: { operationId: randomUUID(), amount } })).status, 400, String(amount));
  }
  assert.equal((await call('POST', '/fundings', { token, raw: '{broken' })).status, 400);
  assert.equal((await call('GET', '/wallets', { token })).body.accountVersion, 0);
});

test('an outcome can be read by its owner only', async () => {
  const [owner, other] = [await newUser(), await newUser()];
  const operationId = randomUUID();
  assert.equal((await call('GET', `/operations/${operationId}`, { token: owner.token })).status, 404);
  const funded = await call('POST', '/fundings', { token: owner.token, body: { operationId, amount: '5.00' } });
  const read = await call('GET', `/operations/${operationId}`, { token: owner.token });
  assert.deepEqual([read.status, read.body], [200, funded.body]);
  assert.equal((await call('GET', `/operations/${operationId}`, { token: other.token })).status, 404);
  assert.deepEqual((await call('GET', '/transactions', { token: other.token })).body.transactions, []);
});

test('history can be read page by page', async () => {
  const { token } = await newUser();
  for (const amount of ['1.00', '2.00', '3.00']) await call('POST', '/fundings', { token, body: { operationId: randomUUID(), amount } });
  const amounts = async (query: string) =>
    (await call('GET', `/transactions?${query}`, { token })).body.transactions.map((t: any) => t.amount);
  assert.deepEqual(await amounts('limit=2'), ['3.00', '2.00']);
  assert.deepEqual(await amounts('limit=2&beforeVersion=2'), ['1.00']);
  assert.equal((await call('GET', '/transactions?limit=0', { token })).status, 400);
});

test('rates: unavailable, then current, then still readable when NBP fails', async () => {
  const { token } = await newUser();
  nbpWorks = false;
  assert.equal(await rates.refresh(), false);
  assert.equal((await call('GET', '/rates', { token })).body.error.code, 'RATES_UNAVAILABLE');
  nbpWorks = true;
  assert.equal(await rates.refresh(), true);
  assert.equal(await rates.refresh(), true); // the same table twice is harmless
  const current = await call('GET', '/rates', { token });
  assert.deepEqual([current.body.effectiveDate, current.body.tradable], ['2026-01-08', true]);
  assert.deepEqual(current.body.rates.map((r: any) => [r.code, r.bid, r.ask]), [['EUR', '4.226600', '4.312000']]);
  nbpWorks = false;
  await rates.refresh();
  assert.equal((await call('GET', '/rates', { token })).status, 200);
  await db.query(`UPDATE rate_syncs SET finished_at = now() - interval '25 hours'`);
  assert.equal((await call('GET', '/rates', { token })).body.tradable, false);
  nbpWorks = true;
});

test('past rates: valid period, empty period, wrong input and NBP failure', async () => {
  const { token } = await newUser();
  const read = (code: string, from: string, to: string) => call('GET', `/rates/${code}/history?from=${from}&to=${to}`, { token });
  assert.deepEqual((await read('EUR', '2026-01-05', '2026-01-07')).body.rates,
    [{ effectiveDate: '2026-01-07', bid: '4.200000', ask: '4.300000' }]);
  assert.deepEqual((await read('EUR', '2026-01-03', '2026-01-04')).body.rates, []);
  for (const [code, from, to] of [['XYZ', '2026-01-05', '2026-01-07'], ['EUR', '2026-01-07', '2026-01-05'],
    ['EUR', '2001-12-01', '2001-12-05'], ['EUR', '2026-01-01', '2026-04-04'], ['EUR', '2999-01-01', '2999-01-02'], ['EUR', 'x', 'y']]) {
    assert.equal((await read(code!, from!, to!)).status, 400, `${code} ${from} ${to}`);
  }
  nbpWorks = false;
  assert.equal((await read('EUR', '2026-01-05', '2026-01-07')).status, 503);
  nbpWorks = true;
});

test('money is exact and rounds half up', () => {
  assert.equal(plnValue('100.00', '4.312000'), '431.20');
  assert.equal(plnValue('0.01', '0.500000'), '0.01'); // exactly half a grosz
  assert.equal(plnValue('0.01', '0.499999'), '0.00');
  assert.equal(plnValue('999999999.99', '4.312000'), '4311999999.96');
});

async function trader(pln = '1000.00') {
  await rates.refresh();
  await db.query(`UPDATE rate_syncs SET finished_at = now() WHERE kind = 'CURRENT' AND succeeded`);
  const { token } = await newUser();
  await call('POST', '/fundings', { token, body: { operationId: randomUUID(), amount: pln } });
  const rateId = (await call('GET', '/rates', { token })).body.rates[0].rateId as string;
  const trade = (side: string, amount: string, extra = {}) =>
    call('POST', '/trades', { token, body: { operationId: randomUUID(), side, currency: 'EUR', amount, rateId, ...extra } });
  const balances = async () => Object.fromEntries(
    (await call('GET', '/wallets', { token })).body.wallets.map((w: any) => [w.currency, w.balance]));
  return { token, rateId, trade, balances };
}

test('buying uses the ask rate, selling uses the bid rate, and both wallets change', async () => {
  const { trade, balances } = await trader();
  const bought = await trade('BUY', '100.00');
  assert.deepEqual([bought.status, bought.body.transaction.plnAmount, bought.body.transaction.appliedRate], [201, '431.20', '4.312000']);
  assert.deepEqual(await balances(), { PLN: '568.80', EUR: '100.00' });
  const sold = await trade('SELL', '100.00');
  assert.deepEqual([sold.status, sold.body.transaction.plnAmount], [201, '422.66']);
  assert.deepEqual(await balances(), { PLN: '991.46', EUR: '0.00' });
});

test('rejections are stored, repeatable and change nothing', async () => {
  const { token, trade, balances } = await trader();
  const operationId = randomUUID();
  const first = await trade('BUY', '1000.00', { operationId });
  assert.deepEqual([first.status, first.body.rejectCode, first.body.transaction], [409, 'INSUFFICIENT_FUNDS', null]);
  await call('POST', '/fundings', { token, body: { operationId: randomUUID(), amount: '9000.00' } });
  assert.deepEqual(await trade('BUY', '1000.00', { operationId }), first); // enough money now, same final answer
  assert.equal((await trade('SELL', '0.01')).body.rejectCode, 'INSUFFICIENT_FUNDS');
  assert.equal((await trade('BUY', '1.00', { rateId: '999999' })).body.rejectCode, 'RATE_CHANGED');
  assert.deepEqual(await balances(), { PLN: '10000.00' });
});

test('trades refuse wrong input', async () => {
  const { trade } = await trader();
  for (const bad of [{ side: 'GIVE' }, { currency: 'PLN' }, { currency: 'XDR' }, { amount: '0.00' }, { amount: '-1.00' },
    { amount: '1' }, { rateId: 'x' }, { operationId: 'x' }]) {
    assert.equal((await trade('BUY', '1.00', bad)).status, 400, JSON.stringify(bad));
  }
});

test('competing purchases cannot spend the same balance', async () => {
  const { token, trade, balances } = await trader('500.00'); // enough for one purchase of 100 EUR
  const answers = await Promise.all(Array.from({ length: 5 }, () => trade('BUY', '100.00')));
  assert.deepEqual(answers.map((a) => a.status).sort(), [201, 409, 409, 409, 409]);
  assert.deepEqual(await balances(), { PLN: '68.80', EUR: '100.00' });
  const history = (await call('GET', '/transactions', { token })).body.transactions;
  assert.equal(history.length, 2);
});

test('trading stops when the rates are old, and the same operation works later', async () => {
  const { trade } = await trader();
  const operationId = randomUUID();
  await db.query(`UPDATE rate_syncs SET finished_at = now() - interval '25 hours'`);
  assert.equal((await trade('BUY', '1.00', { operationId })).body.error.code, 'RATES_UNAVAILABLE');
  await rates.refresh();
  assert.equal((await trade('BUY', '1.00', { operationId })).status, 201);
});

test('the transactions always add up to the balances', async () => {
  const { token, trade, balances } = await trader();
  for (const [side, amount] of [['BUY', '33.33'], ['SELL', '11.11'], ['BUY', '0.01'], ['SELL', '7.77']]) await trade(side!, amount!);
  const total: Record<string, number> = { PLN: 0, EUR: 0 };
  const cents = (value: string) => Math.round(Number(value) * 100);
  for (const t of (await call('GET', '/transactions', { token })).body.transactions) {
    if (t.type === 'FUND') total.PLN! += cents(t.amount);
    else { const sign = t.type === 'BUY' ? 1 : -1; total.PLN! -= sign * cents(t.plnAmount); total.EUR! += sign * cents(t.amount); }
  }
  const now = await balances();
  assert.deepEqual(total, { PLN: cents(now.PLN), EUR: cents(now.EUR) });
});

test('password guessing is stopped after ten wrong attempts', async () => {
  const { email } = await newUser();
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/auth/login', { body: { email, password: 'wrong' } })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { email, password } })).status, 429);
  const other = await newUser();
  assert.equal((await call('POST', '/auth/login', { body: { email: other.email, password } })).status, 200);
});
