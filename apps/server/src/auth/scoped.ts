import { notFound } from '../http/errors';
import type { Queryable } from '../db/queryable';
import type { AuthedUser } from './types';

/**
 * Org scoping, in one place. Admins see everything; every other role only
 * records of their own organisation. A record outside the caller's org is
 * answered with 404 so its existence is not leaked. Travellers have no org
 * and are scoped by ownership (booking id / customer email) at the route.
 */
export function assertOrgAccess(user: AuthedUser, orgId: string | null | undefined): void {
  if (user.role === 'admin') return;
  if (!user.org_id || user.org_id !== orgId) throw notFound();
}

/** Fetch one org-owned row by id, applying the scope check. 404 if missing or foreign. */
export async function loadOwned<R extends { org_id: string }>(
  db: Queryable,
  sql: string,
  params: unknown[],
  user: AuthedUser,
): Promise<R> {
  const { rows } = await db.query<R>(sql, params);
  const row = rows[0];
  if (!row) throw notFound();
  assertOrgAccess(user, row.org_id);
  return row;
}
