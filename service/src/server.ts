import { createApp } from './app.ts';
import { config } from './config.ts';
import { Database } from './Database.ts';
import { NbpClient } from './NbpClient.ts';

const CHECK_EVERY_MS = 30 * 60_000;

export const db = await Database.open({ url: config.databaseUrl, dataDir: config.dataDir });
const { app, rateService } = createApp({
  db, nbp: new NbpClient(config.nbpBaseUrl), allowLocalBrowser: config.allowLocalBrowser,
});

const server = app.listen(config.port, (error) => {
  if (error) { console.error(`Cannot use port ${config.port}: ${error.message}`); process.exit(1); }
  console.log(`KantorMobile service: http://localhost:${config.port}/api/v1/health`);
  console.log(`Database: ${config.databaseUrl ? 'PostgreSQL server' : `built-in PostgreSQL in ${config.dataDir}`}`);
});

const check = async () => console.log((await rateService.refresh()) ? 'NBP rates checked.' : 'Using the stored rates.');
void check();
const timer = setInterval(check, CHECK_EVERY_MS);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    clearInterval(timer);
    server.close(() => void db.close().then(() => process.exit(0)));
    server.closeIdleConnections();
  });
}
