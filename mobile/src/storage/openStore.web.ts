import { LocalStore } from '../core/LocalStore';
import type { PendingOperation, Snapshot } from '../core/types';

/** Browser version, for development only: the same rules on top of localStorage. */
class BrowserStore extends LocalStore {
  constructor() { super(Promise.resolve({ execAsync: async () => {}, runAsync: async () => {}, getFirstAsync: async () => null })); }
  private read<T>(key: string): T | null { const text = localStorage.getItem(key); return text ? (JSON.parse(text) as T) : null; }

  override async readSnapshot<T>(userId: string, key: string) { return this.read<Snapshot<T>>(`kantor.snapshot.${userId}.${key}`); }
  override async saveSnapshot(userId: string, next: Snapshot) {
    const now = await this.readSnapshot(userId, next.key);
    if (now?.accountVersion != null && next.accountVersion !== null && next.accountVersion < now.accountVersion) return;
    localStorage.setItem(`kantor.snapshot.${userId}.${next.key}`, JSON.stringify(next));
  }
  override async readPending(userId: string) { return this.read<PendingOperation>(`kantor.pending.${userId}`); }
  override async savePending(operation: PendingOperation) { localStorage.setItem(`kantor.pending.${operation.userId}`, JSON.stringify(operation)); }
  override async clearPending(userId: string) { localStorage.removeItem(`kantor.pending.${userId}`); }
  override async clearForLogout() {
    for (const key of Object.keys(localStorage)) if (key.startsWith('kantor.snapshot.')) localStorage.removeItem(key);
  }
}
export const openStore = (): LocalStore => new BrowserStore();
