import { Router } from 'express';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { notificationPreferencesSchema, preferencesSchema, profileSchema } from '@surtaal/shared';
import type { AppContext } from '../../context';
import { notifications } from '../../db/schema';
import {
  createTelegramLinkCode,
  getProfileBundle,
  unlinkTelegram,
  updateNotificationPreferences,
  updatePreferences,
  updateProfile,
} from '../../services/users';
import { HttpError, parse, requireAuth, uuidParam } from '../middleware';

export function meRoutes(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth);

  r.get('/', async (req, res) => {
    const bundle = await getProfileBundle(ctx, req.user!.id);
    if (!bundle) throw new HttpError(404, 'User not found');
    res.json(bundle);
  });

  r.put('/profile', async (req, res) => {
    await updateProfile(ctx, req.user!.id, parse(profileSchema, req.body));
    res.json(await getProfileBundle(ctx, req.user!.id));
  });

  r.put('/preferences', async (req, res) => {
    await updatePreferences(ctx, req.user!.id, parse(preferencesSchema, req.body));
    res.json(await getProfileBundle(ctx, req.user!.id));
  });

  r.put('/notification-preferences', async (req, res) => {
    await updateNotificationPreferences(ctx, req.user!.id, parse(notificationPreferencesSchema, req.body));
    res.json(await getProfileBundle(ctx, req.user!.id));
  });

  r.post('/telegram/link', async (req, res) => {
    if (!ctx.integrations.telegram) throw new HttpError(503, 'The Telegram bot is not configured on this server');
    res.json(await createTelegramLinkCode(ctx, req.user!.id));
  });

  r.delete('/telegram', async (req, res) => {
    await unlinkTelegram(ctx, req.user!.id);
    res.status(204).end();
  });

  // In-app notifications
  r.get('/notifications', async (req, res) => {
    const rows = await ctx.db
      .select({ id: notifications.id, type: notifications.type, title: notifications.title, body: notifications.body, competitionId: notifications.competitionId, createdAt: notifications.createdAt, readAt: notifications.readAt })
      .from(notifications)
      .where(and(eq(notifications.userId, req.user!.id), eq(notifications.channel, 'in_app'), sql`${notifications.scheduledFor} <= now()`))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
    const [{ unread }] = (await ctx.db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, req.user!.id), eq(notifications.channel, 'in_app'), isNull(notifications.readAt), sql`${notifications.scheduledFor} <= now()`))) as [{ unread: number }];
    res.json({ items: rows, unread });
  });

  r.post('/notifications/read-all', async (req, res) => {
    await ctx.db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, req.user!.id), isNull(notifications.readAt)));
    res.status(204).end();
  });

  r.post('/notifications/:id/read', async (req, res) => {
    await ctx.db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.id, uuidParam(req)), eq(notifications.userId, req.user!.id)));
    res.status(204).end();
  });

  return r;
}
