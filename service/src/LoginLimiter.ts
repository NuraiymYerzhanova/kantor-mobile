import { ApiError } from './errors.ts';

const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60_000;

/** Slows down password guessing: 10 wrong passwords for one email from one address in 15 minutes. */
export class LoginLimiter {
  private readonly failures = new Map<string, { count: number; until: number }>();

  check(key: string): void {
    const entry = this.failures.get(key);
    if (entry && entry.until > Date.now() && entry.count >= MAX_FAILURES) {
      throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many wrong passwords. Please wait 15 minutes.');
    }
  }
  failed(key: string): void {
    const now = Date.now();
    if (this.failures.size > 10_000) {
      for (const [old, entry] of this.failures) if (entry.until <= now) this.failures.delete(old);
    }
    const entry = this.failures.get(key);
    if (entry && entry.until > now) entry.count++;
    else this.failures.set(key, { count: 1, until: now + WINDOW_MS });
  }
  succeeded(key: string): void { this.failures.delete(key); }
}
