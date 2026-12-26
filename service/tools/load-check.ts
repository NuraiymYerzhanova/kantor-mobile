// Requirement N1: with 20 active users, 95% of the answers arrive within 500 ms.
// Uses a temporary database and a stand-in for NBP. Run: npm run load-check
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.ts';
import { Database } from '../src/Database.ts';
import type { NbpClient } from '../src/NbpClient.ts';

const USERS = 20, ROUNDS = 15;
const db = await Database.open({ url: process.env.TEST_DATABASE_URL });
const nbp = { currentTable: async () => [{ code: 'EUR', tableNo: 'TEST', effectiveDate: '2026-01-08', bid: 4.2, ask: 4.3 }] } as unknown as NbpClient;
const { app, rateService } = createApp({ db, nbp });
await rateService.refresh();
const server = createServer(app);
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

const times: number[] = [];
let failures = 0;
async function call(method: string, path: string, token?: string, body?: unknown, measure = true) {
  const start = performance.now();
  const response = await fetch(base + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  });
  const data: any = await response.json();
  if (measure) times.push(performance.now() - start);
  if (!response.ok) failures++;
  return data;
}
const tokens: string[] = [];
for (let i = 0; i < USERS; i++) {
  const { token } = await call('POST', '/auth/register', undefined, { email: `${randomUUID()}@example.test`, password: 'a long password', displayName: 'Load' }, false);
  await call('POST', '/fundings', token, { operationId: randomUUID(), amount: '10000.00' }, false);
  tokens.push(token);
}
await Promise.all(tokens.map(async (token) => {
  for (let round = 0; round < ROUNDS; round++) {
    const rates = await call('GET', '/rates', token);
    await call('POST', '/trades', token, { operationId: randomUUID(), side: 'BUY', currency: 'EUR', amount: '1.00', rateId: rates.rates[0].rateId });
    await call('GET', '/wallets', token);
    await call('GET', '/transactions', token);
  }
}));
times.sort((a, b) => a - b);
const at = (share: number) => times[Math.floor((times.length - 1) * share)]!.toFixed(0);
console.log(`${USERS} users, ${times.length} requests, ${failures} failures. Median ${at(0.5)} ms, 95% within ${at(0.95)} ms, slowest ${at(1)} ms.`);
console.log(Number(at(0.95)) <= 500 && failures === 0 ? 'N1 passed' : 'N1 FAILED');
server.close(); server.closeAllConnections();
await db.close();
