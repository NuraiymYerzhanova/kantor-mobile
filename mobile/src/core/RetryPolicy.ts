import { ConnectionError, ServiceError, wait } from './ApiClient.ts';

/** Repeats a READ after a temporary failure. Changes never use this: see OperationManager. */
export class RetryPolicy {
  constructor(private readonly delaysMs: number[]) {}

  canRetry(error: unknown, attempt: number): boolean {
    if (attempt > this.delaysMs.length) return false;
    return error instanceof ConnectionError || (error instanceof ServiceError && [502, 503, 504].includes(error.status));
  }

  async run<T>(read: () => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await read();
      } catch (error) {
        if (!this.canRetry(error, attempt)) throw error;
        await wait(this.delaysMs[attempt - 1]!);
      }
    }
  }
}
