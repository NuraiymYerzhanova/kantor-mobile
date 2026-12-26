import type { ApiClient } from './ApiClient.ts';
import type { LocalStore } from './LocalStore.ts';
import { Observable } from './Observable.ts';
import type { RetryPolicy } from './RetryPolicy.ts';
import type { Snapshot } from './types.ts';

const OLD_AFTER_MS = 15 * 60_000;
export const isStale = (snapshot: Snapshot, now = Date.now()) => now - snapshot.fetchedAt > OLD_AFTER_MS;

export const PATHS = {
  rates: '/rates',
  wallets: '/wallets',
  transactions: '/transactions?limit=50',
};

/** All reads: the saved copy first, then a fresh one from the service. */
export class DataRepository {
  userId: string | null = null;
  private readonly live = new Map<string, Observable<Snapshot<any> | null>>();

  constructor(private readonly api: ApiClient, private readonly store: LocalStore, private readonly retry: RetryPolicy) {}

  /** The newest known copy. Screens watch it. */
  watch<T>(path: string): Observable<Snapshot<T> | null> {
    let entry = this.live.get(path);
    if (!entry) this.live.set(path, (entry = new Observable<Snapshot<any> | null>(null)));
    return entry;
  }

  /** Reads the copy saved on the phone. Works without a connection. */
  async load<T>(path: string): Promise<Snapshot<T> | null> {
    const userId = this.userId;
    if (!userId) return null;
    const saved = await this.store.readSnapshot<T>(userId, path).catch(() => null);
    if (saved && userId === this.userId) this.keepNewest(saved);
    return this.watch<T>(path).get();
  }

  /** Reads from the service, with retries. The saved copy stays when this fails. */
  async refresh<T>(path: string): Promise<Snapshot<T>> {
    const userId = this.userId;
    const data = await this.retry.run(() => this.api.get<T>(path));
    const version = (data as { accountVersion?: number }).accountVersion ?? null;
    const snapshot: Snapshot<T> = { key: path, data, accountVersion: version, fetchedAt: Date.now() };
    if (!userId || userId !== this.userId) return snapshot; // the user signed out in the meantime
    if (this.keepNewest(snapshot)) await this.store.saveSnapshot(userId, snapshot).catch(() => {});
    return this.watch<T>(path).get()!;
  }

  forget(): void {
    this.userId = null;
    for (const entry of this.live.values()) entry.set(null);
  }

  /** An answer that was overtaken by a newer one is ignored. */
  private keepNewest(next: Snapshot<any>): boolean {
    const entry = this.watch<any>(next.key);
    const now = entry.get();
    if (now) {
      const older = now.accountVersion !== null && next.accountVersion !== null && next.accountVersion !== now.accountVersion
        ? next.accountVersion < now.accountVersion
        : next.fetchedAt < now.fetchedAt;
      if (older) return false;
    }
    entry.set(next);
    return true;
  }
}
