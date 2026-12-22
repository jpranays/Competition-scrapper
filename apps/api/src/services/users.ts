import crypto from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { AccountInput, NotificationPreferencesInput, PreferencesInput, ProfileInput, RegisterInput } from '@surtaal/shared';
import type { AppContext } from '../context';
import type { DbOrTx } from '../db/client';
import { notificationPreferences, userPreferences, userProfiles, users } from '../db/schema';
import { hashPassword, verifyPassword } from './auth/password';
import { destroyUserSessions } from './auth/sessions';
import { recomputeMatches } from './match-store';

export class ConflictError extends Error {}

export class SignUpClosedError extends Error {}

type Role = 'user' | 'admin';

/** Locked accounts do not count, so an admin can lock one to make room for a replacement. */
async function hasRoomFor(db: DbOrTx, env: AppContext['env'], role: Role): Promise<boolean> {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.role, role), isNull(users.disabledAt)));
  return row!.n < (role === 'admin' ? env.MAX_ADMIN_ACCOUNTS : env.MAX_USER_ACCOUNTS);
}

/** Whether the public sign-up form should be offered. */
export const signUpOpen = (ctx: AppContext) => hasRoomFor(ctx.db, ctx.env, 'user');

export async function registerUser(ctx: AppContext, input: RegisterInput) {
  const admins = (ctx.env.ADMIN_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const role: Role = admins.includes(input.email) ? 'admin' : 'user';
  const closed = () => new SignUpClosedError('Sign-up is closed: this site already has all its accounts');
  if (!(await hasRoomFor(ctx.db, ctx.env, role))) throw closed();
  const existing = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email), columns: { id: true } });
  if (existing) throw new ConflictError('An account with this email already exists');
  const passwordHash = await hashPassword(input.password);
  const user = await ctx.db.transaction(async (tx) => {
    // One sign-up at a time, so two simultaneous requests cannot both take the last place.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('surtaal:sign-up'))`);
    if (!(await hasRoomFor(tx, ctx.env, role))) throw closed();
    const [u] = await tx
      .insert(users)
      .values({ email: input.email, passwordHash, displayName: input.displayName, role })
      .returning();
    await tx.insert(userProfiles).values({ userId: u!.id });
    await tx.insert(userPreferences).values({ userId: u!.id, allIndia: true });
    await tx.insert(notificationPreferences).values({ userId: u!.id });
    return u!;
  });
  await recomputeMatches(ctx.db, ctx.today(), { userId: user.id });
  return user;
}

export class WrongPasswordError extends Error {}

/** Change email and/or password. Signs the user out everywhere; the caller starts a new session. */
export async function updateAccount(ctx: AppContext, userId: string, input: AccountInput) {
  const user = await ctx.db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) throw new WrongPasswordError('Your current password is incorrect');
  if (input.email !== user.email) {
    const taken = await ctx.db.query.users.findFirst({ where: eq(users.email, input.email), columns: { id: true } });
    if (taken) throw new ConflictError('An account with this email already exists');
  }
  const [updated] = await ctx.db
    .update(users)
    .set({ email: input.email, ...(input.newPassword ? { passwordHash: await hashPassword(input.newPassword) } : {}) })
    .where(eq(users.id, userId))
    .returning();
  await destroyUserSessions(ctx.db, userId);
  return updated!;
}

export async function getProfileBundle(ctx: AppContext, userId: string) {
  const [u, profile, prefs, notif] = await Promise.all([
    ctx.db.query.users.findFirst({ where: eq(users.id, userId) }),
    ctx.db.query.userProfiles.findFirst({ where: eq(userProfiles.userId, userId) }),
    ctx.db.query.userPreferences.findFirst({ where: eq(userPreferences.userId, userId) }),
    ctx.db.query.notificationPreferences.findFirst({ where: eq(notificationPreferences.userId, userId) }),
  ]);
  if (!u) return null;
  return {
    profile: {
      displayName: u.displayName,
      email: u.email,
      birthDate: profile?.birthDate ?? null,
      city: profile?.city ?? null,
      state: profile?.state ?? null,
      experienceLevel: profile?.experienceLevel ?? null,
      isStudent: profile?.isStudent ?? null,
      gender: profile?.gender ?? null,
      bio: profile?.bio ?? null,
      onboarded: !!profile?.onboardedAt,
    },
    preferences: {
      preferredCities: prefs?.preferredCities ?? [],
      preferredStates: prefs?.preferredStates ?? [],
      allIndia: prefs?.allIndia ?? true,
      onlineOnly: prefs?.onlineOnly ?? false,
      includeInternationalOnline: prefs?.includeInternationalOnline ?? true,
      willingToTravel: prefs?.willingToTravel ?? false,
      styles: prefs?.styles ?? [],
      allStyles: prefs?.allStyles ?? true,
      participationTypes: prefs?.participationTypes ?? [],
      feePreference: prefs?.feePreference ?? 'any',
      minPrizeInr: prefs?.minPrizeInr ?? null,
      auditionMode: prefs?.auditionMode ?? 'any',
    } satisfies PreferencesInput,
    notifications: {
      telegramEnabled: notif?.telegramEnabled ?? true,
      emailEnabled: notif?.emailEnabled ?? false,
      notifyNewMatches: notif?.notifyNewMatches ?? true,
      minMatchScore: notif?.minMatchScore ?? 60,
      reminderDays: notif?.reminderDays ?? [7, 3, 1],
      auditionDayReminder: notif?.auditionDayReminder ?? true,
      remindForStrongMatches: notif?.remindForStrongMatches ?? false,
      notifyUpdates: notif?.notifyUpdates ?? true,
    } satisfies NotificationPreferencesInput,
    telegram: {
      linked: !!u.telegramChatId,
      username: u.telegramUsername,
      botUsername: ctx.env.TELEGRAM_BOT_USERNAME ?? null,
      available: ctx.integrations.telegram,
    },
    emailAvailable: ctx.integrations.email,
  };
}

export async function updateProfile(ctx: AppContext, userId: string, input: ProfileInput) {
  await ctx.db.transaction(async (tx) => {
    await tx.update(users).set({ displayName: input.displayName }).where(eq(users.id, userId));
    const values = {
      birthDate: input.birthDate,
      city: input.city || null,
      state: input.state || null,
      experienceLevel: input.experienceLevel,
      isStudent: input.isStudent,
      gender: input.gender,
      bio: input.bio || null,
      onboardedAt: new Date(),
    };
    await tx.insert(userProfiles).values({ userId, ...values }).onConflictDoUpdate({ target: userProfiles.userId, set: values });
  });
  await recomputeMatches(ctx.db, ctx.today(), { userId });
}

export async function updatePreferences(ctx: AppContext, userId: string, input: PreferencesInput) {
  await ctx.db.insert(userPreferences).values({ userId, ...input }).onConflictDoUpdate({ target: userPreferences.userId, set: input });
  await ctx.db
    .insert(userProfiles)
    .values({ userId, onboardedAt: new Date() })
    .onConflictDoUpdate({ target: userProfiles.userId, set: { onboardedAt: new Date() } });
  await recomputeMatches(ctx.db, ctx.today(), { userId });
}

export async function updateNotificationPreferences(ctx: AppContext, userId: string, input: NotificationPreferencesInput) {
  const values = { ...input, reminderDays: [...new Set(input.reminderDays)].sort((a, b) => b - a) };
  await ctx.db.insert(notificationPreferences).values({ userId, ...values }).onConflictDoUpdate({ target: notificationPreferences.userId, set: values });
}

/** One-time code for linking a Telegram chat via t.me/<bot>?start=<code>. Valid for 30 minutes. */
export async function createTelegramLinkCode(ctx: AppContext, userId: string) {
  const code = crypto.randomBytes(12).toString('base64url');
  await ctx.db.update(users).set({ telegramLinkCode: code, telegramLinkCodeExpiresAt: new Date(Date.now() + 30 * 60_000) }).where(eq(users.id, userId));
  return { code, url: ctx.env.TELEGRAM_BOT_USERNAME ? `https://t.me/${ctx.env.TELEGRAM_BOT_USERNAME}?start=${code}` : null };
}

export async function unlinkTelegram(ctx: AppContext, userId: string) {
  await ctx.db.update(users).set({ telegramChatId: null, telegramUsername: null }).where(eq(users.id, userId));
}
