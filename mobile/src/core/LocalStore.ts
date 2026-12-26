import type { PendingOperation, Snapshot } from './types.ts';

/** The few database calls that LocalStore needs. expo-sqlite has the same methods. */
export interface SqlDatabase {
  execAsync(sql: string): Promise<unknown>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null>;
}

/** The phone's own SQLite database: dated copies of server data and one pending change per user. */
export class LocalStore {
  private readonly ready: Promise<SqlDatabase>;

  constructor(open: Promise<SqlDatabase>) {
    this.ready = open.then(async (db) => {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS snapshot (
          user_id TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL,
          account_version INTEGER, fetched_at INTEGER NOT NULL, PRIMARY KEY (user_id, key));
        CREATE TABLE IF NOT EXISTS pending_operation (user_id TEXT PRIMARY KEY, operation TEXT NOT NULL);`);
      return db;
    });
  }

  async readSnapshot<T>(userId: string, key: string): Promise<Snapshot<T> | null> {
    const row = await (await this.ready).getFirstAsync<{ data: string; account_version: number | null; fetched_at: number }>(
      'SELECT data, account_version, fetched_at FROM snapshot WHERE user_id = ? AND key = ?', userId, key);
    return row && { key, data: JSON.parse(row.data) as T, accountVersion: row.account_version, fetchedAt: row.fetched_at };
  }

  /** A copy with a lower account version never replaces a newer one, not even by accident. */
  async saveSnapshot(userId: string, snapshot: Snapshot): Promise<void> {
    await (await this.ready).runAsync(
      `INSERT INTO snapshot (user_id, key, data, account_version, fetched_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, key) DO UPDATE SET
         data = excluded.data, account_version = excluded.account_version, fetched_at = excluded.fetched_at
       WHERE excluded.account_version IS NULL OR snapshot.account_version IS NULL
         OR excluded.account_version >= snapshot.account_version`,
      userId, snapshot.key, JSON.stringify(snapshot.data), snapshot.accountVersion, snapshot.fetchedAt);
  }

  async readPending(userId: string): Promise<PendingOperation | null> {
    const row = await (await this.ready).getFirstAsync<{ operation: string }>(
      'SELECT operation FROM pending_operation WHERE user_id = ?', userId);
    return row && (JSON.parse(row.operation) as PendingOperation);
  }
  async savePending(operation: PendingOperation): Promise<void> {
    await (await this.ready).runAsync(
      'INSERT OR REPLACE INTO pending_operation (user_id, operation) VALUES (?, ?)', operation.userId, JSON.stringify(operation));
  }
  async clearPending(userId: string): Promise<void> {
    await (await this.ready).runAsync('DELETE FROM pending_operation WHERE user_id = ?', userId);
  }

  /** Deletes all saved data. A pending change stays, so its outcome is still found at the next sign-in. */
  async clearForLogout(): Promise<void> {
    await (await this.ready).runAsync('DELETE FROM snapshot');
  }
}
