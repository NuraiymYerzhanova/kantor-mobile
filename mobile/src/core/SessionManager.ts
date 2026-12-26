import type { ApiClient } from './ApiClient.ts';
import type { Session, User } from './types.ts';

export interface TokenStore {
  read(): Promise<string | null>;
  save(value: string): Promise<void>;
  clear(): Promise<void>;
}

/** Keeps the user signed in, also after the app is closed. */
export class SessionManager {
  constructor(private readonly api: ApiClient, private readonly tokens: TokenStore) {}

  /** Returns the saved user, or null when there is no usable session on the phone. */
  async restore(): Promise<User | null> {
    try {
      const saved = await this.tokens.read();
      const session = saved ? (JSON.parse(saved) as Session) : null;
      if (session && Date.parse(session.expiresAt) > Date.now()) {
        this.api.token = session.token;
        return session.user;
      }
    } catch { /* an unreadable session is the same as no session */ }
    await this.forget();
    return null;
  }

  register(email: string, password: string, displayName: string) {
    return this.start('/auth/register', { email, password, displayName });
  }
  login(email: string, password: string) {
    return this.start('/auth/login', { email, password });
  }

  /** Signs out on the phone even if the service cannot be reached. */
  async logout(): Promise<void> {
    const ending = this.api.post('/auth/logout').catch(() => {});
    await this.forget();
    void ending;
  }

  async forget(): Promise<void> {
    this.api.token = null;
    await this.tokens.clear().catch(() => {});
  }

  private async start(path: string, body: unknown): Promise<User> {
    const session = await this.api.post<Session>(path, body);
    this.api.token = session.token;
    await this.tokens.save(JSON.stringify(session));
    return session.user;
  }
}
