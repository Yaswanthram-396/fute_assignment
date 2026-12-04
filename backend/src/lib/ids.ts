import { z } from 'zod';
import { notFound } from './errors';

const uuid = z.uuid();

// A malformed ID can never match a record, so answer exactly like a missing one.
export function parseId(raw: unknown, what = 'Resource'): string {
  const parsed = uuid.safeParse(raw);
  if (!parsed.success) throw notFound(`${what} not found`);
  return parsed.data;
}
