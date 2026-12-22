import crypto from 'node:crypto';
import { and, eq, gt, lt } from 'drizzle-orm';
import type { SessionUser } from '@surtaal/shared';
import type { Db } from '../../db/client';
import { sessions, userProfiles, users } from '../../db/schema';

export const SESSION_COOKIE = 'surtaal_session';

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

/** Opaque, random session token. Only its hash is stored, so a DB leak cannot be replayed. */
export async function createSession(db: Db, userId: string, ttlDays: number, meta: { userAgent?: string; ip?: string }) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
  await db.insert(sessions).values({ tokenHash: sha256(token), userId, expiresAt, userAgent: meta.userAgent?.slice(0, 300), ip: meta.ip?.slice(0, 64) });
  return { token, expiresAt };
}

export async function resolveSession(db: Db, token: string | undefined, ttlDays: number): Promise<SessionUser | null> {
  if (!token || token.length > 200) return null;
  const hash = sha256(token);
  const [row] = await db
    .select({ user: users, session: sessions, onboardedAt: userProfiles.onboardedAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
    .where(and(eq(sessions.tokenHash, hash), gt(sessions.expiresAt, new Date())));
  if (!row || row.user.disabledAt) return null;
  // Sliding expiration: extend when less than half the lifetime remains.
  if (row.session.expiresAt.getTime() - Date.now() < (ttlDays * 86_400_000) / 2) {
    await db.update(sessions).set({ expiresAt: new Date(Date.now() + ttlDays * 86_400_000) }).where(eq(sessions.tokenHash, hash));
  }
  return toSessionUser(row.user, row.onboardedAt);
}

export function toSessionUser(u: typeof users.$inferSelect, onboardedAt: Date | null): SessionUser {
  return { id: u.id, email: u.email, displayName: u.displayName, role: u.role, telegramLinked: !!u.telegramChatId, onboarded: !!onboardedAt };
}

export async function destroySession(db: Db, token: string | undefined) {
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}

export async function destroyUserSessions(db: Db, userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId));
}

export async function purgeExpiredSessions(db: Db) {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
