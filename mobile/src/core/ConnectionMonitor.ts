import type { ApiClient } from './ApiClient.ts';
import { Observable } from './Observable.ts';

export type ConnectionStatus = 'ONLINE' | 'OFFLINE';

/**
 * Knows whether the SERVICE can be reached. The phone's own network state is only a hint:
 * Wi-Fi can be connected without internet access.
 */
export class ConnectionMonitor {
  readonly status = new Observable<ConnectionStatus>('ONLINE');
  private timer: ReturnType<typeof setTimeout> | null = null;
  private checking: Promise<ConnectionStatus> | null = null;
  private stopped = false;

  constructor(private readonly api: ApiClient) {
    // One failed request can be bad luck, so it starts a check. An answer is proof.
    api.onContact = (reached) => { if (reached) this.settle('ONLINE'); else void this.check(); };
  }

  /** Asks the service for a sign of life. */
  check(): Promise<ConnectionStatus> {
    this.checking ??= this.ask().finally(() => { this.checking = null; });
    return this.checking;
  }

  /** The phone reports that its network changed. */
  phoneNetworkChanged(connected: boolean): void {
    if (connected) void this.check(); else this.settle('OFFLINE');
  }

  stop(): void { this.stopped = true; if (this.timer) clearTimeout(this.timer); }

  private async ask(): Promise<ConnectionStatus> {
    const reached = await this.api.get('/health', this.api.times.healthTimeout).then(() => true, () => false);
    this.settle(reached ? 'ONLINE' : 'OFFLINE');
    return this.status.get();
  }

  private settle(next: ConnectionStatus): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.status.set(next);
    // While offline, keep looking, so the app notices by itself when the service is back.
    if (next === 'OFFLINE' && !this.stopped) this.timer = setTimeout(() => void this.check(), this.api.times.offlineCheck);
  }
}
