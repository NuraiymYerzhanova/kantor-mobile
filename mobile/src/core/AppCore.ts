import { ApiClient, type Times } from './ApiClient.ts';
import { ConnectionMonitor } from './ConnectionMonitor.ts';
import { DataRepository } from './DataRepository.ts';
import type { LocalStore } from './LocalStore.ts';
import { Observable } from './Observable.ts';
import { OperationManager } from './OperationManager.ts';
import { RetryPolicy } from './RetryPolicy.ts';
import { SessionManager, type TokenStore } from './SessionManager.ts';
import { SyncManager } from './SyncManager.ts';
import type { User } from './types.ts';

/** Everything behind the screens. It has no React code, so the tests can run it without a phone. */
export class AppCore {
  readonly user = new Observable<User | null>(null);
  readonly notice = new Observable<string | null>(null);
  readonly api: ApiClient;
  readonly monitor: ConnectionMonitor;
  readonly data: DataRepository;
  readonly operations: OperationManager;
  readonly sync: SyncManager;
  private readonly sessions: SessionManager;

  constructor(private readonly parts: {
    baseUrl: string; store: LocalStore; tokens: TokenStore; newId: () => string; times?: Times;
  }) {
    this.api = new ApiClient(parts.baseUrl, parts.times);
    this.monitor = new ConnectionMonitor(this.api);
    this.data = new DataRepository(this.api, parts.store, new RetryPolicy(this.api.times.retryDelays));
    this.operations = new OperationManager(this.api, parts.store, this.monitor, parts.newId);
    this.sync = new SyncManager(this.monitor, this.data, this.operations);
    this.sessions = new SessionManager(this.api, parts.tokens);
    this.api.onSessionEnded = () => {
      void this.sessions.forget();
      this.leave();
      this.notice.set('Your session has ended. Please sign in again.');
    };
  }

  /** Start of the app. Works offline: the session and the saved data are on the phone. */
  async open(): Promise<void> {
    const user = await this.sessions.restore();
    if (user) await this.enter(user);
  }
  async register(email: string, password: string, name: string) { await this.enter(await this.sessions.register(email, password, name)); }
  async login(email: string, password: string) { await this.enter(await this.sessions.login(email, password)); }

  async logout(): Promise<void> {
    this.leave();
    this.notice.set(null);
    await this.sessions.logout();
    await this.parts.store.clearForLogout();
  }

  private async enter(user: User): Promise<void> {
    this.data.userId = user.id;
    await this.operations.start(user.id);
    this.notice.set(null);
    this.user.set(user);
    if (this.operations.pending.get()) void this.sync.syncAll();
  }
  private leave(): void {
    this.user.set(null);
    this.operations.stop();
    this.data.forget();
  }
}
