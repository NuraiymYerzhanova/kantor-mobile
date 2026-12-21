import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL,
  dataDir: process.env.DATA_DIR ?? './data',
  nbpBaseUrl: process.env.NBP_BASE_URL ?? 'https://api.nbp.pl/api',
  // Browsers may call the service only from local development pages.
  allowLocalBrowser: process.env.NODE_ENV !== 'production',
};
