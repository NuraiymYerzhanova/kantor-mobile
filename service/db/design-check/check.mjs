// M1 design check. Loads the real migration into PGlite (PostgreSQL compiled to
// run inside Node) and exercises the planned rule for data-changing requests.
// It is a design prototype, not the web service. PGlite has one connection, so
// competing requests on several connections are tested later (scenarios S8 and S10).
// Run: npm install && npm run design-check
import { readFile } from 'node:fs/promises';
import { randomUUID as uuid, createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { PGlite, types } from '@electric-sql/pglite';

const db = new PGlite({ parsers: { [types.NUMERIC]: v => v } });
await db.exec(await readFile(new URL('../migrations/001_init.sql', import.meta.url), 'utf8'));

const hash = r => createHash('sha256')
  .update(JSON.stringify([r.type, r.currency, r.amount, r.rateId ?? null])).digest('hex');

function execute(userId, r, { failBeforeCommit = false } = {}) {
  const h = hash(r);
  return db.transaction(async c => {
    // 1. Lock the account, so changes to one account run one at a time.
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [userId]);
    // 2. Seen before? Return the stored outcome and change nothing.
    const old = (await c.query(
      'SELECT * FROM operations WHERE user_id=$1 AND operation_id=$2', [userId, r.id])).rows[0];
    if (old) {
      return old.request_hash === h
        ? { status: old.status, code: old.reject_code, replayed: true }
        : { status: 'ID_REUSED' };
    }
    // 3. Check the business rules.
    let reject = null, rateId = null, applied = null, pln = r.amount;
    if (r.type !== 'FUND') {
      const rate = (await c.query(`SELECT id, bid, ask FROM exchange_rates
        WHERE currency_code=$1 ORDER BY effective_date DESC LIMIT 1`, [r.currency])).rows[0];
      if (rate.id !== r.rateId) reject = 'RATE_CHANGED';
      rateId = rate.id;
      applied = r.type === 'BUY' ? rate.ask : rate.bid;
      pln = (await c.query('SELECT round($1::numeric * $2::numeric, 2) AS v', [r.amount, applied])).rows[0].v;
      if (!reject && Number(pln) === 0) reject = 'AMOUNT_TOO_SMALL';
      const [cur, need] = r.type === 'BUY' ? ['PLN', pln] : [r.currency, r.amount];
      const enough = (await c.query(`SELECT 1 FROM wallets WHERE user_id=$1 AND currency_code=$2
        AND balance >= $3::numeric`, [userId, cur, need])).rows.length > 0;
      if (!reject && !enough) reject = 'INSUFFICIENT_FUNDS';
    }
    // 4. Store the outcome; a success also changes balances, version and ledger.
    await c.query(`INSERT INTO operations(user_id,operation_id,request_hash,type,status,reject_code)
      VALUES($1,$2,$3,$4,$5,$6)`,
      [userId, r.id, h, r.type, reject ? 'REJECTED' : 'COMPLETED', reject]);
    if (!reject) {
      const add = async (cur, v) => {
        await c.query(`INSERT INTO wallets(user_id,currency_code) VALUES($1,$2)
          ON CONFLICT DO NOTHING`, [userId, cur]);
        await c.query(`UPDATE wallets SET balance = balance + $3::numeric, updated_at = now()
          WHERE user_id=$1 AND currency_code=$2`, [userId, cur, v]);
      };
      if (r.type === 'FUND') await add('PLN', pln);
      if (r.type === 'BUY') { await add('PLN', '-' + pln); await add(r.currency, r.amount); }
      if (r.type === 'SELL') { await add(r.currency, '-' + r.amount); await add('PLN', pln); }
      const v = (await c.query(`UPDATE users SET account_version = account_version + 1
        WHERE id=$1 RETURNING account_version`, [userId])).rows[0].account_version;
      await c.query(`INSERT INTO transactions(user_id,operation_id,type,currency_code,amount,
        pln_amount,rate_id,applied_rate,account_version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [userId, r.id, r.type, r.currency, r.amount, pln, rateId, applied, v]);
    }
    if (failBeforeCommit) throw new Error('simulated crash');
    return { status: reject ? 'REJECTED' : 'COMPLETED', code: reject };
  });
}

const one = async (s, p) => (await db.query(s, p)).rows[0];
const user = (await one(`INSERT INTO users(email,password_hash,display_name)
  VALUES('check@example.test','x','Check') RETURNING id`)).id;
const sync = (await one(`INSERT INTO rate_syncs(kind,succeeded) VALUES('CURRENT',true) RETURNING id`)).id;
const addRate = async (d, b, a) => (await one(`INSERT INTO exchange_rates(currency_code,sync_id,
  table_no,effective_date,bid,ask) VALUES('EUR',$1,'TEST',$2,$3,$4) RETURNING id`, [sync, d, b, a])).id;
const rateId = await addRate('2026-01-05', '4.2266', '4.3120');   // invented test rate
const bal = async c => (await one(
  'SELECT balance FROM wallets WHERE user_id=$1 AND currency_code=$2', [user, c]))?.balance ?? '0.00';
const count = async () => Number((await one('SELECT count(*) AS n FROM transactions WHERE user_id=$1', [user])).n);
const buy = (amount, id = uuid(), rate = rateId) => ({ id, type: 'BUY', currency: 'EUR', amount, rateId: rate });

let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('PASS ', name); };

await check('Funding adds the virtual PLN', async () => {
  await execute(user, { id: uuid(), type: 'FUND', currency: 'PLN', amount: '1000.00' });
  assert.equal(await bal('PLN'), '1000.00');
});
const first = buy('100.00');
await check('A purchase changes both wallets and writes one ledger row', async () => {
  assert.equal((await execute(user, first)).status, 'COMPLETED');
  assert.deepEqual([await bal('PLN'), await bal('EUR'), await count()], ['568.80', '100.00', 2]);
});
await check('A repeated request returns the stored outcome with no second effect', async () => {
  const r = await execute(user, first);
  assert.ok(r.replayed && r.status === 'COMPLETED');
  assert.deepEqual([await bal('PLN'), await count()], ['568.80', 2]);
});
await check('The same operation ID with different content is refused', async () => {
  assert.equal((await execute(user, { ...first, amount: '5.00' })).status, 'ID_REUSED');
});
await check('A purchase above the balance is rejected and changes no balance', async () => {
  const r = buy('500.00');
  assert.equal((await execute(user, r)).code, 'INSUFFICIENT_FUNDS');
  assert.ok((await execute(user, r)).replayed);
  assert.deepEqual([await bal('PLN'), await count()], ['568.80', 2]);
});
await check('A crash before commit leaves nothing; the same ID then succeeds', async () => {
  const r = buy('10.00');
  await assert.rejects(execute(user, r, { failBeforeCommit: true }));
  assert.deepEqual([await bal('PLN'), await count()], ['568.80', 2]);
  assert.equal((await execute(user, r)).status, 'COMPLETED');
  assert.equal(await bal('PLN'), '525.68');
});
await check('A sale changes both wallets at the bid rate', async () => {
  assert.equal((await execute(user, { ...buy('20.00'), type: 'SELL' })).status, 'COMPLETED');
  assert.deepEqual([await bal('PLN'), await bal('EUR')], ['610.21', '90.00']);
});
await check('An outdated rate is rejected and changes no balance', async () => {
  await addRate('2026-01-07', '4.2300', '4.3154');
  assert.equal((await execute(user, buy('1.00'))).code, 'RATE_CHANGED');
  assert.equal(await bal('PLN'), '610.21');
});
await check('Ledger totals equal the wallet balances', async () => {
  const s = await one(`SELECT sum(CASE type WHEN 'BUY' THEN -pln_amount ELSE pln_amount END) AS pln,
    sum(CASE type WHEN 'BUY' THEN amount WHEN 'SELL' THEN -amount ELSE 0 END) AS eur
    FROM transactions WHERE user_id=$1`, [user]);
  assert.deepEqual([s.pln, s.eur], [await bal('PLN'), await bal('EUR')]);
});
await check('The database itself refuses a negative balance', async () => {
  await assert.rejects(db.query('UPDATE wallets SET balance = -1 WHERE user_id=$1', [user]), /wallets_balance_check/);
});
console.log(`\n${passed} of ${passed} checks passed on ${(await one('SELECT version() AS v')).v.split(' ').slice(0, 2).join(' ')}`);
await db.close();
