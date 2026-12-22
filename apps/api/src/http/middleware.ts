import type { NextFunction, Request, Response } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ZodError, type z } from 'zod';
import type { SessionUser } from '@surtaal/shared';
import type { AppContext } from '../context';
import { resolveSession, SESSION_COOKIE } from '../services/auth/sessions';
import { BadRequestError } from '../services/admin';
import { UnsupportedMediaError } from '../services/assets';
import { NotFoundError } from '../services/tracking';
import { ConflictError, SignUpClosedError } from '../services/users';

declare module 'express-serve-static-core' {
  interface Request {
    user?: SessionUser;
  }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function authenticate(ctx: AppContext) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const token = req.cookies?.[SESSION_COOKIE] as string | undefined;
    if (token) req.user = (await resolveSession(ctx.db, token, ctx.env.SESSION_TTL_DAYS)) ?? undefined;
    next();
  };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Please sign in'));
  next();
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) return next(new HttpError(401, 'Please sign in'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'Admin access required'));
  next();
}

/** CSRF defence: state-changing requests must come from an allowed origin (cookies are SameSite=Lax too). */
export function originCheck(allowed: string[]) {
  const set = new Set(allowed.map((o) => o.replace(/\/$/, '')));
  return (req: Request, _res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin') ?? (req.get('referer') ? new URL(req.get('referer')!).origin : null);
    if (!origin) {
      // Non-browser clients (curl, tests) send no Origin; they cannot carry a victim's cookie cross-site.
      return req.get('sec-fetch-site') === 'cross-site' ? next(new HttpError(403, 'Cross-site request blocked')) : next();
    }
    if (!set.has(origin)) return next(new HttpError(403, 'Origin not allowed'));
    next();
  };
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

export const uuidParam = (req: Request, name = 'id'): string => {
  const v = String(req.params[name] ?? '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw new HttpError(400, `Invalid ${name}`);
  return v;
};

export function errorHandler(ctx: AppContext) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: 'Validation failed', issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) });
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
    if (err instanceof NotFoundError) return res.status(404).json({ error: err.message });
    if (err instanceof SignUpClosedError) return res.status(403).json({ error: err.message });
    if (err instanceof ConflictError) return res.status(409).json({ error: err.message });
    if (err instanceof BadRequestError || err instanceof UnsupportedMediaError) return res.status(400).json({ error: err.message });
    const e = err as { type?: string; status?: number; code?: string };
    if (e?.type === 'entity.too.large' || e?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Upload too large' });
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON' });
    if (e?.code === 'LIMIT_UNEXPECTED_FILE') return res.status(400).json({ error: 'Unexpected file field' });
    ctx.logger.error({ err, path: req.path }, 'unhandled error');
    res.status(500).json({ error: 'Something went wrong' });
  };
}

export const limiters = {
  auth: rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts; try again later' } }),
  submit: rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: (req) => req.user?.id ?? ipKeyGenerator(req.ip ?? '0.0.0.0'), message: { error: 'Submission limit reached; try again later' } }),
  api: rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests' } }),
};
