import { z } from 'zod';
import { unprocessable } from './errors';

export function parseBody<T extends z.ZodTypeAny>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    throw unprocessable(`Validation failed — ${issues}`);
  }
  return result.data;
}

export const idParam = z.string().uuid('Invalid id');
