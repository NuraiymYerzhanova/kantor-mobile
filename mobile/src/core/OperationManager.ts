import { type ApiClient, ConnectionError, messageOf, ServiceError, wait } from './ApiClient.ts';
import type { ConnectionMonitor } from './ConnectionMonitor.ts';
import type { LocalStore } from './LocalStore.ts';
import { Observable } from './Observable.ts';
import type { ChangeRequest, Outcome, PendingOperation } from './types.ts';

export type Result =
  | { kind: 'COMPLETED' | 'REJECTED'; operationId: string; request: ChangeRequest; outcome: Outcome }
  | { kind: 'REFUSED'; operationId: string; request: ChangeRequest; message: string };

export type Blocked = 'OFFLINE' | 'UNCONFIRMED' | null;

/**
 * Sends changes. The rule: never claim a result that the service has not confirmed,
 * and never send one intention under two operation IDs.
 */
export class OperationManager {
  /** The change whose outcome is still unknown, or null. */
  readonly pending = new Observable<PendingOperation | null>(null);
  /** The last final result, until the user closes it. */
  readonly result = new Observable<Result | null>(null);
  readonly working = new Observable(false);
  /** Called after a final result, so the balances can be refreshed. */
  onSettled: () => void = () => {};
  private userId: string | null = null;
  private recovering: Promise<void> | null = null;

  constructor(
    private readonly api: ApiClient, private readonly store: LocalStore,
    private readonly monitor: ConnectionMonitor, private readonly newId: () => string,
  ) {}

  /** Loads a change that was interrupted, for example because the app was closed. */
  async start(userId: string): Promise<void> {
    this.userId = userId;
    const saved = await this.store.readPending(userId).catch(() => null);
    if (userId === this.userId) this.pending.set(saved && { ...saved, state: 'UNCONFIRMED' });
  }
  stop(): void {
    this.userId = null;
    this.pending.set(null);
    this.result.set(null);
  }

  /** Why a new change is not possible now. */
  blocked(): Blocked {
    if (this.pending.get()) return 'UNCONFIRMED';
    return this.monitor.status.get() === 'OFFLINE' ? 'OFFLINE' : null;
  }
  canSubmit(): boolean { return this.blocked() === null && !this.working.get(); }

  async submit(request: ChangeRequest): Promise<void> {
    if (!this.userId || !this.canSubmit()) return;
    this.working.set(true);
    try {
      this.result.set(null);
      const operation: PendingOperation = {
        operationId: this.newId(), userId: this.userId, request, state: 'SENDING', createdAt: Date.now(),
      };
      // Saved BEFORE sending. If the app stops now, the ID is still known at the next start.
      await this.store.savePending(operation);
      this.pending.set(operation);
      if (!(await this.send(operation))) await this.recover();
    } finally {
      this.working.set(false);
    }
  }

  /** Finds out what happened to the pending change. Safe to call at any time. */
  recover(): Promise<void> {
    this.recovering ??= this.findOutcome().finally(() => { this.recovering = null; });
    return this.recovering;
  }

  private async findOutcome(): Promise<void> {
    const operation = this.pending.get();
    if (!operation) return;
    await this.markUnconfirmed(operation);
    let sentAgain = false;
    for (const delay of this.api.times.outcomeChecks) {
      await wait(delay);
      if (this.pending.get()?.operationId !== operation.operationId) return;
      try {
        const outcome = await this.api.get<Outcome>(`/operations/${operation.operationId}`);
        return await this.settle(operation, { kind: outcome.status, outcome });
      } catch (error) {
        if (!(error instanceof ServiceError) || error.status !== 404) {
          if (error instanceof ServiceError && error.status === 401) return; // continues after the next sign-in
          continue; // still no contact: check again
        }
        // The service never saw it. Sending the same ID again cannot do it twice,
        // not even if the first copy arrives late.
        if (sentAgain) continue;
        sentAgain = true;
        if (await this.send(operation)) return;
      }
    }
  }

  /** Returns true when the outcome is final. */
  private async send(operation: PendingOperation): Promise<boolean> {
    const { operationId, request } = operation;
    try {
      const outcome = request.type === 'FUND'
        ? await this.api.post<Outcome>('/fundings', { operationId, amount: request.amount })
        : await this.api.post<Outcome>('/trades', {
          operationId, side: request.type, currency: request.currency, amount: request.amount, rateId: request.rateId,
        });
      await this.settle(operation, { kind: 'COMPLETED', outcome });
      return true;
    } catch (error) {
      if (error instanceof ServiceError) {
        const outcome = error.body as Outcome | null;
        if (error.status === 409 && outcome?.status === 'REJECTED') {
          await this.settle(operation, { kind: 'REJECTED', outcome });
          return true;
        }
        // These answers prove that nothing was changed.
        if ([400, 422].includes(error.status) || error.code === 'RATES_UNAVAILABLE') {
          await this.settle(operation, { kind: 'REFUSED', message: error.message });
          return true;
        }
      } else if (!(error instanceof ConnectionError)) {
        console.warn(messageOf(error));
      }
      await this.markUnconfirmed(operation);
      return false;
    }
  }

  private async markUnconfirmed(operation: PendingOperation): Promise<void> {
    if (this.pending.get()?.operationId !== operation.operationId || this.pending.get()?.state === 'UNCONFIRMED') return;
    const next: PendingOperation = { ...operation, state: 'UNCONFIRMED' };
    this.pending.set(next);
    await this.store.savePending(next);
  }

  private async settle(operation: PendingOperation,
    final: { kind: 'COMPLETED' | 'REJECTED'; outcome: Outcome } | { kind: 'REFUSED'; message: string }): Promise<void> {
    await this.store.clearPending(operation.userId);
    if (this.pending.get()?.operationId !== operation.operationId) return; // signed out in the meantime
    this.pending.set(null);
    this.result.set({ operationId: operation.operationId, request: operation.request, ...final });
    this.onSettled();
  }
}
