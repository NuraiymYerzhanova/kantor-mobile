import Constants from 'expo-constants';

const READ_TIMEOUT_MS = 5000;
const CHANGE_TIMEOUT_MS = 10000;

/** The service answered and refused the request, for example because of a wrong amount. */
export class ServiceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

/** No usable answer. For a change, this does NOT mean that the service did nothing. */
export class ConnectionError extends Error {
  constructor(readonly timedOut: boolean) {
    super(timedOut ? 'The service took too long to answer.' : 'Cannot reach the service. Check your connection.');
  }
}

/** In development the service runs on the same computer as Expo, so its address is known. */
function serviceAddress(): string {
  const chosen = process.env.EXPO_PUBLIC_API_URL;
  if (chosen) return chosen;
  const computer = Constants.expoConfig?.hostUri?.split(':')[0] ?? 'localhost';
  return `http://${computer}:4000/api/v1`;
}

/** The only code that uses the network. */
export class ApiClient {
  token: string | null = null;
  /** Called when the service no longer accepts the session. */
  onSessionEnded: () => void = () => {};

  constructor(private readonly baseUrl = serviceAddress()) {}

  get<T>(path: string): Promise<T> { return this.send<T>('GET', path, READ_TIMEOUT_MS); }
  post<T>(path: string, body?: unknown): Promise<T> { return this.send<T>('POST', path, CHANGE_TIMEOUT_MS, body); }

  private async send<T>(method: string, path: string, timeoutMs: number, body?: unknown): Promise<T> {
    const token = this.token;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let status: number;
    let data: any;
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
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new ConnectionError(controller.signal.aborted);
    } finally {
      clearTimeout(timer);
    }
    if (status >= 200 && status < 300) return data as T;
    if (status === 401 && token && token === this.token) this.onSessionEnded();
    throw new ServiceError(status, data?.error?.code ?? 'SERVER_ERROR', data?.error?.message ?? 'Something went wrong.');
  }
}

export const messageOf = (error: unknown) =>
  error instanceof ServiceError || error instanceof ConnectionError ? error.message : 'Something went wrong in the app.';
