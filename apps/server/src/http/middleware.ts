import { NextFunction, Request, Response } from 'express';
import { HttpError } from './errors';
import { config } from '../config';

/** Correlation id on every response; request id is echoed in error bodies. */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const id = req.headers['x-request-id']?.toString() ?? `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  res.locals.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * Refuse state-changing requests that do not come from our own web origin
 * (cross-site form / fetch protection for the cookie session).
 * Requests without an Origin header (mobile/API clients, tests) are allowed.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction): void {
  const methods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  if (!methods.has(req.method)) return next();
  const origin = req.headers.origin?.toString();
  if (origin && origin !== config.webOrigin) {
    return next(new HttpError(403, 'bad_origin', 'Request origin is not allowed'));
  }
  next();
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, requestId: res.locals.requestId },
    });
    return;
  }
  // Postgres unique / FK / check violations -> 409, everything else 500.
  const pgErr = err as { code?: string; detail?: string };
  if (pgErr.code === '23505' || pgErr.code === '23503' || pgErr.code === '23514') {
    res.status(409).json({
      error: { code: 'conflict', message: 'The request conflicts with existing data.', requestId: res.locals.requestId },
    });
    return;
  }
  console.error(`[${res.locals.requestId}]`, err);
  res.status(500).json({
    error: { code: 'internal_error', message: 'Internal server error', requestId: res.locals.requestId },
  });
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: { code: 'not_found', message: 'Route not found', requestId: res.locals.requestId } });
}
