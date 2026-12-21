import { z } from 'zod';
import { ApiError } from '../errors.ts';

export function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0]!;
  const field = issue.path.join('.');
  throw new ApiError(400, 'VALIDATION_ERROR', field && /^(Invalid|Too)/.test(issue.message) ? `${field}: ${issue.message}` : issue.message);
}
