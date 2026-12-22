import { Router, type CookieOptions } from 'express';
import { eq } from 'drizzle-orm';
import { accountSchema, loginSchema, registerSchema } from '@surtaal/shared';
import type { AppContext } from '../../context';
import { userProfiles, users } from '../../db/schema';
import { DUMMY_HASH, verifyPassword } from '../../services/auth/password';
import { createSession, destroySession, SESSION_COOKIE, toSessionUser } from '../../services/auth/sessions';
import { registerUser, updateAccount, WrongPasswordError } from '../../services/users';
import { HttpError, limiters, parse, requireAuth } from '../middleware';

export function authRoutes(ctx: AppContext) {
  const r = Router();
  const cookie = (expires: Date): CookieOptions => ({ httpOnly: true, secure: ctx.env.COOKIE_SECURE, sameSite: 'lax', path: '/', expires });

  r.post('/register', limiters.auth, async (req, res) => {
    const input = parse(registerSchema, req.body);
    const user = await registerUser(ctx, input);
    const s = await createSession(ctx.db, user.id, ctx.env.SESSION_TTL_DAYS, { userAgent: req.get('user-agent'), ip: req.ip });
    res.cookie(SESSION_COOKIE, s.token, cookie(s.expiresAt)).status(201).json({ user: toSessionUser(user, null) });
  });

  r.post('/login', limiters.auth, async (req, res) => {
    const input = parse(loginSchema, req.body);
    const user = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email) });
    // Always run a hash comparison so response time doesn't reveal whether the account exists.
    const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || user.disabledAt) throw new HttpError(401, 'Incorrect email or password');
    await ctx.db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    const profile = await ctx.db.query.userProfiles.findFirst({ where: eq(userProfiles.userId, user.id), columns: { onboardedAt: true } });
    const s = await createSession(ctx.db, user.id, ctx.env.SESSION_TTL_DAYS, { userAgent: req.get('user-agent'), ip: req.ip });
    res.cookie(SESSION_COOKIE, s.token, cookie(s.expiresAt)).json({ user: toSessionUser(user, profile?.onboardedAt ?? null) });
  });

  r.put('/account', limiters.auth, requireAuth, async (req, res) => {
    const input = parse(accountSchema, req.body);
    try {
      const user = await updateAccount(ctx, req.user!.id, input);
      const s = await createSession(ctx.db, user.id, ctx.env.SESSION_TTL_DAYS, { userAgent: req.get('user-agent'), ip: req.ip });
      res.cookie(SESSION_COOKIE, s.token, cookie(s.expiresAt)).status(204).end();
    } catch (err) {
      if (err instanceof WrongPasswordError) throw new HttpError(400, err.message);
      throw err;
    }
  });

  r.post('/logout', async (req, res) => {
    await destroySession(ctx.db, req.cookies?.[SESSION_COOKIE]);
    res.clearCookie(SESSION_COOKIE, { path: '/' }).status(204).end();
  });

  r.get('/session', (req, res) => {
    res.json({ user: req.user ?? null });
  });

  return r;
}
