import type { ConnectionMonitor } from './ConnectionMonitor.ts';
import { type DataRepository, PATHS } from './DataRepository.ts';
import { Observable } from './Observable.ts';
import type { OperationManager } from './OperationManager.ts';

export type SyncState = 'IDLE' | 'RUNNING' | 'DONE' | 'FAILED';

/** Brings the phone back into agreement with the service after the connection returns. */
export class SyncManager {
  readonly state = new Observable<SyncState>('IDLE');
  /** When the last synchronisation finished. */
  finishedAt: number | null = null;
  private running: Promise<void> | null = null;
  private last = '';

  constructor(
    private readonly monitor: ConnectionMonitor,
    private readonly data: DataRepository,
    private readonly operations: OperationManager,
  ) {
    this.last = monitor.status.get();
    monitor.status.subscribe(() => {
      const now = monitor.status.get();
      const returned = this.last === 'OFFLINE' && now === 'ONLINE';
      this.last = now;
      if (now === 'OFFLINE') this.state.set('IDLE');
      if (returned) void this.syncAll();
    });
    operations.onSettled = () => void this.refreshAccount().catch(() => {});
  }

  /** Hides the message about the last synchronisation. */
  dismiss(): void { if (this.state.get() !== 'RUNNING') this.state.set('IDLE'); }

  syncAll(): Promise<void> {
    this.running ??= this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run(): Promise<void> {
    if (!this.data.userId) return;
    this.state.set('RUNNING');
    try {
      // The order matters: first the unknown change, then the balances that it may have changed.
      await this.operations.recover();
      // An attempt that began while offline may have just given up. Try once more with the connection back.
      if (this.operations.pending.get()) await this.operations.recover();
      await this.refreshAccount();
      await this.data.refresh(PATHS.rates);
      this.finishedAt = Date.now();
      this.state.set('DONE');
    } catch {
      this.finishedAt = Date.now();
      this.state.set('FAILED');
    }
  }

  private refreshAccount() {
    return Promise.all([this.data.refresh(PATHS.wallets), this.data.refresh(PATHS.transactions)]);
  }
}
