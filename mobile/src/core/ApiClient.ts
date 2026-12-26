/** All waiting times in one place, in milliseconds. The tests use the same values, only faster. */
export const TIMES = {
  readTimeout: 5000, changeTimeout: 10_000, healthTimeout: 3000,
  retryDelays: [1000, 2000], outcomeChecks: [1000, 2000, 4000], offlineCheck: 4000,
};
export type Times = typeof TIMES;

/** The service answered and refused the request, for example because of a wrong amount. */
export class ServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly body: unknown = null) { super(message); }
}

/** No usable answer. For a change, this does NOT mean that the service did nothing. */
export class ConnectionError extends Error {
  constructor(readonly timedOut: boolean) {
    super(timedOut ? 'The service took too long to answer.' : 'Cannot reach the service. Check your connection.');
  }
}

/** The only code that uses the network. */
export class ApiClient {
  token: string | null = null;
  /** Called when the service no longer accepts the session. */
  onSessionEnded: () => void = () => {};
  /** Called after every request: did the service answer? */
  onContact: (reached: boolean) => void = () => {};

  constructor(private readonly baseUrl: string, readonly times: Times = TIMES) {}

  get<T>(path: string, timeoutMs = this.times.readTimeout): Promise<T> { return this.send<T>('GET', path, timeoutMs); }
  post<T>(path: string, body?: unknown): Promise<T> { return this.send<T>('POST', path, this.times.changeTimeout, body); }

  private async send<T>(method: string, path: string, timeoutMs: number, body?: unknown): Promise<T> {
    const token = this.token;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let status: number;
    let data: any = null;
    try {
      const response = await fetch(this.baseUrl + path, {
        method,
        signal: controller.signal,
        headers: {
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      status = response.status;
      const text = await response.text(); // the timeout covers the whole answer
      try { data = text ? JSON.parse(text) : null; } catch { if (response.ok) throw new Error('unreadable answer'); }
    } catch {
      this.onContact(false);
      throw new ConnectionError(controller.signal.aborted);
    } finally {
      clearTimeout(timer);
    }
    this.onContact(true);
    if (status >= 200 && status < 300) return data as T;
    if (status === 401 && token && token === this.token) this.onSessionEnded();
    throw new ServiceError(status, data?.error?.code ?? 'SERVER_ERROR', data?.error?.message ?? 'Something went wrong.', data);
  }
}

export const messageOf = (error: unknown) =>
  error instanceof ServiceError || error instanceof ConnectionError ? error.message : 'Something went wrong in the app.';
export const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
