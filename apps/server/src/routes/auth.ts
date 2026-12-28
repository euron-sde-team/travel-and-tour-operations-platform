import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { parseBody } from '../http/validate';
import { unauthorized, conflict } from '../http/errors';
import { hashPassword, verifyPassword } from '../auth/password';
import { clearSessionCookie, requireAuth, requireRole, setSessionCookie } from '../auth/session';
import { audit } from '../db/audit';
import type { Role } from '../auth/types';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const createUserSchema = z.object({
  org_id: z.string().uuid().optional(),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['admin', 'agency_owner', 'consultant', 'operations', 'guide', 'finance', 'traveller'] as const),
  display_name: z.string().min(1).max(120),
});

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = parseBody(loginSchema, req.body);
    const { rows } = await query<{
      id: string; org_id: string | null; email: string; password_hash: string; role: Role; display_name: string;
    }>('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw unauthorized('Invalid email or password');
    }
    setSessionCookie(res, user);
    res.json({ user: { id: user.id, org_id: user.org_id, email: user.email, role: user.role, display_name: user.display_name } });
  } catch (err) { next(err); }
});

authRouter.post('/logout', requireAuth, (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  const u = req.user!;
  res.json({ user: { id: u.id, org_id: u.org_id, email: u.email, role: u.role, display_name: u.display_name } });
});

/** Admins create users in any org; agency owners only in their own org. */
authRouter.post('/users', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    const body = parseBody(createUserSchema, req.body);
    if (req.user!.role === 'agency_owner') {
      if (body.org_id && body.org_id !== req.user!.org_id) throw conflict('Agency owners manage only their own organisation');
      if (body.role === 'admin') throw conflict('Agency owners cannot create platform admins');
    }
    const passwordHash = await hashPassword(body.password);
    const user = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO users (org_id, email, password_hash, role, display_name)
         VALUES ($1, $2, $3, $4, $5) RETURNING id, org_id, email, role, display_name`,
        [body.org_id ?? req.user!.org_id ?? null, body.email, passwordHash, body.role, body.display_name],
      );
      await audit(client, req.user!, 'user', rows[0].id, 'user.created', { email: body.email, role: body.role });
      return rows[0];
    });
    res.status(201).json({ user });
  } catch (err) { next(err); }
});

authRouter.get('/users', requireAuth, requireRole('admin', 'agency_owner'), async (req, res, next) => {
  try {
    const scope = req.user!.role === 'admin' ? 'all' : req.user!.org_id;
    const { rows } = await query(
      scope === 'all'
        ? 'SELECT id, org_id, email, role, display_name, created_at FROM users ORDER BY created_at DESC LIMIT 200'
        : 'SELECT id, org_id, email, role, display_name, created_at FROM users WHERE org_id = $1 ORDER BY created_at DESC LIMIT 200',
      scope === 'all' ? [] : [scope],
    );
    res.json({ users: rows });
  } catch (err) { next(err); }
});
