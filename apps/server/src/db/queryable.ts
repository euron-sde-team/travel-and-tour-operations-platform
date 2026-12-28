import type { PoolClient } from 'pg';
import { query, type Row } from './pool';

/** Minimal query surface shared by the pool wrapper and transaction clients. */
export interface Queryable {
  query: <T extends Row = Row>(text: string, params?: unknown[]) => Promise<{ rows: T[] }>;
}

export const poolQueryable: Queryable = {
  query: async <T extends Row>(text: string, params: unknown[] = []) => ({ rows: (await query(text, params)).rows as T[] }),
};

export function clientQueryable(client: PoolClient): Queryable {
  return {
    query: async <T extends Row>(text: string, params: unknown[] = []) => ({
      rows: (await client.query(text, params as never[])).rows as T[],
    }),
  };
}
