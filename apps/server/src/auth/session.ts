import { NextFunction, Request, Response } from 'express';
import { parse as parseCookies, serialize as serializeCookie } from 'cookie';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { unauthorized, forbidden } from '../http/errors';
import { query } from '../db/pool';
import type { Role } from './types';

export const SESSION_COOKIE = 'tt_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours

export interface SessionPayload {
  sub: string; // user id
  org_id: string | null;
  role: Role;
}

export function signSession(user: { id: string; org_id: string | null; role: Role }): string {
  return jwt.sign({ sub: user.id, org_id: user.org_id, role: user.role }, config.jwtSecret, {
    expiresIn: SESSION_TTL_SECONDS,
  });
}

export function setSessionCookie(res: Response, user: { id: string; org_id: string | null; role: Role }): void {
  res.setHeader(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, signSession(user), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_TTL_SECONDS,
      secure: config.cookieSecure,
    }),
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0, secure: config.cookieSecure }),
  );
}

/** Load the user from the session cookie, or 401. Verifies the user still exists. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const cookies = parseCookies(typeof req.headers.cookie === 'string' ? req.headers.cookie : '');
    const token = cookies[SESSION_COOKIE];
    if (!token) throw unauthorized();
    const payload = jwt.verify(token, config.jwtSecret) as SessionPayload;
    const { rows } = await query<{
      id: string; org_id: string | null; email: string; role: Role; display_name: string;
    }>('SELECT id, org_id, email, role, display_name FROM users WHERE id = $1', [payload.sub]);
    if (!rows[0]) throw unauthorized('Session user no longer exists');
    req.user = rows[0];
    next();
  } catch (err) {
    if (err instanceof Error && err.name === 'JsonWebTokenError') return next(unauthorized('Invalid session'));
    next(err);
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
