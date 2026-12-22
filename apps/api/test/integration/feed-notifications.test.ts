import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { notifications, users } from '../../src/db/schema';
import { dispatchDueNotifications, planReminders } from '../../src/services/notifications/notifications';
import { expireCompetitions } from '../../src/jobs/handlers';
import { agent, createTestEnv, signUp, type TestEnv } from '../helpers';
import type { CompetitionInput } from '@surtaal/shared';
import { REFERENCE_COMPETITION } from '../../src/db/seed-data';

let t: TestEnv;
let user: Awaited<ReturnType<typeof signUp>>;
let admin: Awaited<ReturnType<typeof signUp>>;
let userId: string;
const ids: Record<string, string> = {};

const comp = (patch: Partial<CompetitionInput> & { title: string }): CompetitionInput => ({
  ...structuredClone(REFERENCE_COMPETITION),
  organizerName: null,
  registration: { ...REFERENCE_COMPETITION.registration, phones: [], emails: [] },
  rounds: [],
  totalPrizeInr: null,
  prizeText: null,
  ...patch,
});

beforeAll(async () => {
  t = await createTestEnv();
  admin = await signUp(t.app, 'admin@example.com', 'Admin');
  user = await signUp(t.app, 'singer@example.com', 'Meera');
  userId = (await t.ctx.db.query.users.findFirst({ where: eq(users.email, 'singer@example.com') }))!.id;
  await t.ctx.db.update(users).set({ telegramChatId: '555' }).where(eq(users.id, userId));
  await user.put('/api/me/profile').send({ displayName: 'Meera', birthDate: '2000-03-01', city: 'Pune', state: 'Maharashtra', experienceLevel: 'intermediate', isStudent: false, gender: 'female', bio: null });
  await user.put('/api/me/preferences').send({ preferredCities: ['Pune'], preferredStates: ['Maharashtra'], allIndia: false, onlineOnly: false, includeInternationalOnline: true, willingToTravel: false, styles: ['ghazal', 'patriotic'], allStyles: false, participationTypes: [], feePreference: 'any', minPrizeInr: null, auditionMode: 'any' });
  await user.put('/api/me/notification-preferences').send({ telegramEnabled: true, emailEnabled: true, notifyNewMatches: true, minMatchScore: 60, reminderDays: [7, 3, 1], auditionDayReminder: true, remindForStrongMatches: false, notifyUpdates: true });

  const create = async (key: string, input: CompetitionInput) => {
    const res = await admin.post('/api/admin/competitions').send(input);
    expect(res.status).toBe(201);
    ids[key] = res.body.id;
  };
  await create('ghazal', comp({ title: 'Pune Ghazal Utsav Auditions', styles: ['ghazal'], city: 'Pune', mode: 'offline', totalPrizeInr: 100000, registration: { ...REFERENCE_COMPETITION.registration, phones: [], emails: [], deadline: '2026-12-27', feeInr: 0, url: 'https://example.org/ghazal' }, finaleDate: '2027-01-30' }));
  await create('online', comp({ title: 'All India Online Idol', styles: ['bollywood_playback'], city: null, state: null, mode: 'online', totalPrizeInr: 500000, registration: { ...REFERENCE_COMPETITION.registration, phones: [], emails: [], deadline: '2027-02-15', feeInr: 499 }, finaleDate: '2027-03-01' }));
  await create('closed', comp({ title: 'Closed Kolkata Contest', styles: ['folk'], city: 'Kolkata', state: 'West Bengal', mode: 'offline', registration: { ...REFERENCE_COMPETITION.registration, phones: [], emails: [], deadline: '2026-12-10' }, finaleDate: '2027-01-05' }));
  await create('teens', comp({ title: 'Teen Voice Mumbai', styles: [], city: 'Mumbai', mode: 'offline', eligibility: { ...REFERENCE_COMPETITION.eligibility, minAge: 13, maxAge: 19 }, registration: { ...REFERENCE_COMPETITION.registration, phones: [], emails: [], deadline: '2027-01-20' }, finaleDate: '2027-02-10' }));
});
afterAll(() => t.close());

describe('opportunity feed', () => {
  it('hides closed registrations by default and shows them on request', async () => {
    const titles = (await user.get('/api/opportunities')).body.items.map((i: { title: string }) => i.title);
    expect(titles).not.toContain('Closed Kolkata Contest');
    const all = (await user.get('/api/opportunities?includeClosed=true')).body.items.map((i: { title: string }) => i.title);
    expect(all).toContain('Closed Kolkata Contest');
  });

  it('ranks by relevance with explanations', async () => {
    const items = (await user.get('/api/opportunities?sort=relevance')).body.items;
    // Both local opportunities in her styles outrank the online Bollywood one; ties break on the nearer deadline.
    expect(items.slice(0, 2).map((i: { title: string }) => i.title).sort()).toEqual(['GenZ Sampurna Vande Mataram – Singing and Music Competition', 'Pune Ghazal Utsav Auditions']);
    const ghazal = items.find((i: { title: string }) => i.title === 'Pune Ghazal Utsav Auditions');
    expect(ghazal.match.score).toBeGreaterThanOrEqual(90);
    expect(ghazal.match.reasons.some((r: { text: string }) => /ghazal/i.test(r.text))).toBe(true);
    expect(items.at(-1).title).toBe('Teen Voice Mumbai');
    const teen = items.find((i: { title: string }) => i.title === 'Teen Voice Mumbai');
    expect(teen.match.eligibility).toBe('ineligible');
  });

  it('filters by style, mode, fee, prize, deadline window, eligibility and search', async () => {
    const q = async (qs: string) => (await user.get(`/api/opportunities?${qs}`)).body.items.map((i: { title: string }) => i.title);
    expect(await q('styles=ghazal')).toEqual(['Pune Ghazal Utsav Auditions']);
    expect(await q('modes=online')).toEqual(expect.arrayContaining(['All India Online Idol', 'GenZ Sampurna Vande Mataram – Singing and Music Competition']));
    expect(await q('fee=free')).toEqual(['Pune Ghazal Utsav Auditions']);
    expect(await q('fee=paid')).toEqual(['All India Online Idol']);
    expect(await q('minPrize=400000&sort=prize')).toEqual(['All India Online Idol']);
    expect(await q('minPrize=200000&sort=prize')).toEqual(['All India Online Idol', 'GenZ Sampurna Vande Mataram – Singing and Music Competition']);
    expect(await q('deadlineWithinDays=7&sort=deadline')).toEqual(['GenZ Sampurna Vande Mataram – Singing and Music Competition', 'Pune Ghazal Utsav Auditions']);
    expect(await q('eligibleOnly=true')).not.toContain('Teen Voice Mumbai');
    expect(await q('q=idol')).toEqual(['All India Online Idol']);
    expect(await q('cities=mumbai')).toEqual(['Teen Voice Mumbai']);
    expect(await q('verification=unverified')).toEqual(['GenZ Sampurna Vande Mataram – Singing and Music Competition']);
  });

  it('tracks personal status independently of the global record', async () => {
    const id = ids.ghazal!;
    expect((await user.patch(`/api/opportunities/${id}/tracking`).send({ status: 'interested' })).status).toBe(200);
    await user.patch(`/api/opportunities/${id}/tracking`).send({ notes: 'Prepare Mehdi Hassan ghazal' });
    const detail = (await user.get(`/api/opportunities/${id}`)).body;
    expect(detail.tracking).toEqual({ saved: true, hidden: false, status: 'interested' });
    expect(detail.trackingDetail.notes).toBe('Prepare Mehdi Hassan ghazal');
    expect(detail.trackingDetail.history.map((h: { status: string }) => h.status)).toEqual(['interested']);
    const other = await signUp(t.app, 'other@example.com');
    expect((await other.get(`/api/opportunities/${id}`)).body.tracking).toBeNull();
    expect((await user.get('/api/opportunities?view=saved')).body.items.map((i: { id: string }) => i.id)).toEqual([id]);
  });

  it('hides dismissed opportunities', async () => {
    await user.patch(`/api/opportunities/${ids.teens}/tracking`).send({ hidden: true });
    expect((await user.get('/api/opportunities')).body.items.map((i: { id: string }) => i.id)).not.toContain(ids.teens);
    expect((await user.get('/api/opportunities?view=hidden')).body.items.map((i: { id: string }) => i.id)).toEqual([ids.teens]);
  });

  it('computes dashboard stats', async () => {
    const s = (await user.get('/api/opportunities/stats')).body;
    expect(s).toMatchObject({ saved: 1, applied: 0 });
    expect(s.totalOpportunities).toBe(3);
    expect(s.closingSoon).toBe(2);
  });

  it('rejects invalid ids and query values', async () => {
    expect((await user.patch('/api/opportunities/not-a-uuid/tracking').send({ saved: true })).status).toBe(400);
    expect((await user.get('/api/opportunities?pageSize=1000')).status).toBe(400);
  });
});

describe('notifications', () => {
  it('queued new-match alerts on creation for matching users (in-app + telegram + email)', async () => {
    const rows = await t.ctx.db.select().from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.type, 'new_match')));
    const ghazal = rows.filter((r) => r.competitionId === ids.ghazal);
    expect(ghazal.map((r) => r.channel).sort()).toEqual(['email', 'in_app', 'telegram']);
    // Ineligible or closed opportunities are never announced
    expect(rows.some((r) => r.competitionId === ids.teens || r.competitionId === ids.closed)).toBe(false);
  });

  it('dispatches due notifications once', async () => {
    const r1 = await dispatchDueNotifications(t.ctx);
    expect(r1.sent).toBeGreaterThan(0);
    const toUser = t.telegram.sent.filter((s) => s.chatId === '555');
    expect(toUser.some((s) => s.msg?.title.includes('Pune Ghazal Utsav'))).toBe(true);
    expect(toUser.find((s) => s.msg?.title.includes('Pune Ghazal'))!.msg!.registrationUrl).toBe('https://example.org/ghazal');
    expect(t.email.sent.some((s) => s.to === 'singer@example.com')).toBe(true);
    const r2 = await dispatchDueNotifications(t.ctx);
    expect(r2.sent).toBe(0);
  });

  it('plans one deadline reminder per bucket and never duplicates', async () => {
    // Ghazal deadline 27 Dec; today 21 Dec → 6 days left → 7-day bucket.
    const first = await planReminders(t.ctx);
    expect(first.deadline).toBe(3); // 3 channels
    expect((await planReminders(t.ctx)).deadline).toBe(0);
    t.clock.now = new Date('2026-12-24T10:00:00Z'); // 3 days left
    expect((await planReminders(t.ctx)).deadline).toBe(3);
    t.clock.now = new Date('2026-12-25T10:00:00Z'); // 2 days left — still the 3-day bucket
    expect((await planReminders(t.ctx)).deadline).toBe(0);
    const reminders = await t.ctx.db.select().from(notifications).where(and(eq(notifications.type, 'deadline_reminder'), eq(notifications.channel, 'telegram')));
    expect(reminders.map((r) => r.payload.bucket).sort()).toEqual([3, 7]);
  });

  it('cancels reminders when the deadline changes and alerts trackers about the update', async () => {
    const current = (await admin.get(`/api/admin/competitions/${ids.ghazal}`)).body.input;
    current.registration.deadline = '2027-01-05';
    const upd = await admin.put(`/api/admin/competitions/${ids.ghazal}`).send(current);
    expect(upd.body.changed).toContain('registrationDeadline');
    const updates = await t.ctx.db.select().from(notifications).where(and(eq(notifications.type, 'competition_updated'), eq(notifications.userId, userId)));
    expect(updates.length).toBe(3);
    t.telegram.sent = [];
    const r = await dispatchDueNotifications(t.ctx);
    expect(r.cancelled).toBeGreaterThanOrEqual(1); // stale 3-day reminder for the old deadline
    expect(t.telegram.sent.some((s) => s.msg?.title.startsWith('Updated:'))).toBe(true);
    expect(t.telegram.sent.some((s) => s.msg?.title.includes('closes'))).toBe(false);
  });

  it('sends an audition-day reminder to people who applied', async () => {
    const current = (await admin.get(`/api/admin/competitions/${ids.online}`)).body.input;
    current.rounds = [{ roundNumber: 1, name: 'Online audition', kind: 'audition', mode: 'online', startDate: '2026-12-26', endDate: '2026-12-26', venue: null, city: null, onlinePlatform: 'Zoom', submissionRequirements: null, songDuration: null, notes: null }];
    await admin.put(`/api/admin/competitions/${ids.online}`).send(current);
    await user.patch(`/api/opportunities/${ids.online}/tracking`).send({ status: 'applied' });
    t.clock.now = new Date('2026-12-26T03:00:00Z'); // 08:30 IST
    const r = await planReminders(t.ctx);
    expect(r.audition).toBe(3);
  });

  it('expires finished competitions and lists in-app notifications', async () => {
    t.clock.now = new Date('2027-01-06T03:00:00Z');
    expect(await expireCompetitions(t.ctx)).toBeGreaterThanOrEqual(1); // the closed Kolkata contest
    const inbox = (await user.get('/api/me/notifications')).body;
    expect(inbox.unread).toBeGreaterThan(0);
    await user.post('/api/me/notifications/read-all');
    expect((await user.get('/api/me/notifications')).body.unread).toBe(0);
  });

  it('does not let another user read someone else’s submission', async () => {
    const res = await user.post('/api/submissions').field('text', 'Open singing auditions in Pune, register now — call 9123456780');
    const stranger = await signUp(t.app, 'stranger@example.com');
    expect((await stranger.get(`/api/submissions/${res.body.id}`)).status).toBe(404);
    expect((await agent(t.app).get(`/api/submissions/${res.body.id}`)).status).toBe(401);
  });
});
