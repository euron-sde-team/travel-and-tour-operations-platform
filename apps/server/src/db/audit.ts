import { PoolClient } from 'pg';
import type { AuthedUser } from '../auth/types';

export async function audit(
  db: PoolClient,
  user: AuthedUser,
  entityType: string,
  entityId: string,
  action: string,
  details: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `INSERT INTO audit_events (org_id, actor_id, entity_type, entity_id, action, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [user.org_id, user.id, entityType, entityId, action, JSON.stringify(details)],
  );
}
