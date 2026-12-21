import { mkdir, readdir, readFile } from 'node:fs/promises';
import { PGlite, types as liteTypes } from '@electric-sql/pglite';
import pg from 'pg';

export type Row = Record<string, any>;
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<Row[]>;
}

const asText = (value: string) => value;
const migrations = new URL('../db/migrations/', import.meta.url);

/**
 * One interface for two ways to run PostgreSQL:
 * a server (DATABASE_URL), or PGlite, which runs inside this process.
 * Decimals, big integers and dates stay text, so no accuracy is lost.
 */
export class Database implements Queryable {
  private constructor(
    readonly query: Queryable['query'],
    readonly transaction: <T>(work: (tx: Queryable) => Promise<T>) => Promise<T>,
    readonly close: () => Promise<void>,
  ) {}

  static async open(options: { url?: string; dataDir?: string }): Promise<Database> {
    const db = options.url ? Database.server(options.url) : await Database.embedded(options.dataDir);
    await db.migrate();
    return db;
  }

  private static server(url: string): Database {
    for (const type of [pg.types.builtins.NUMERIC, pg.types.builtins.INT8, pg.types.builtins.DATE]) {
      pg.types.setTypeParser(type, asText);
    }
    const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
    pool.on('error', (error) => console.error('Database connection lost:', error.message));
    return new Database(
      async (sql, params) => (await pool.query(sql, params)).rows,
      async (work) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await work({ query: async (sql, params) => (await client.query(sql, params)).rows });
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK').catch(() => {});
          throw error;
        } finally {
          client.release();
        }
      },
      () => pool.end(),
    );
  }

  private static async embedded(dataDir?: string): Promise<Database> {
    if (dataDir) await mkdir(dataDir, { recursive: true });
    const lite = await PGlite.create({
      dataDir,
      parsers: { [liteTypes.NUMERIC]: asText, [liteTypes.INT8]: asText, [liteTypes.DATE]: asText },
    });
    return new Database(
      async (sql, params) => (await lite.query<Row>(sql, params)).rows,
      (work) => lite.transaction((tx) =>
        work({ query: async (sql, params) => (await tx.query<Row>(sql, params)).rows })) as Promise<any>,
      () => lite.close(),
    );
  }

  /** Runs each new file from db/migrations once, in name order. */
  private async migrate(): Promise<void> {
    await this.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY)');
    const done = new Set((await this.query('SELECT name FROM schema_migrations')).map((row) => row.name));
    for (const name of (await readdir(migrations)).filter((file) => file.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      const statements = splitStatements(await readFile(new URL(name, migrations), 'utf8'));
      await this.transaction(async (tx) => {
        for (const statement of statements) await tx.query(statement);
        await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
      });
    }
  }
}

/** The migration files hold no semicolons inside text, so a simple split is enough. */
function splitStatements(sql: string): string[] {
  return sql.replace(/--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean);
}
