import { Pool, PoolClient, QueryResultRow } from 'pg';
import { config } from '../config';

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 10,
});

export type Row = Record<string, any>;

export async function query<R extends Row = Row>(
  text: string,
  params: unknown[] = [],
): Promise<{ rows: R[]; rowCount: number | null }> {
  const result = await pool.query<R>(text, params as never[]);
  return { rows: result.rows as R[], rowCount: result.rowCount };
}

/** Run fn inside a transaction; rolls back on any throw. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
