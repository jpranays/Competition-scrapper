import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { agent, createTestEnv, signUp, type TestEnv } from '../helpers';

let t: TestEnv;
beforeAll(async () => {
  t = await createTestEnv();
});
afterAll(() => t.close());

describe('authentication', () => {
  it('registers, keeps a session cookie and returns the session user', async () => {
    const a = await signUp(t.app, 'Asha@Example.com', 'Asha');
    const res = await a.get('/api/auth/session');
    expect(res.body.user).toMatchObject({ email: 'asha@example.com', displayName: 'Asha', role: 'user', onboarded: false });
  });

  it('sets an httpOnly SameSite cookie and stores only a hash of the token', async () => {
    const res = await request(t.app).post('/api/auth/register').set('Origin', 'http://localhost:5173').send({ email: 'cookie@example.com', password: 'a-strong-password', displayName: 'C' });
    const cookie = res.headers['set-cookie']![0]!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const token = /surtaal_session=([^;]+)/.exec(cookie)![1]!;
    const rows = await t.ctx.dbHandle.pool.query('select token_hash from sessions');
    expect(rows.rows.some((r: { token_hash: string }) => r.token_hash === token)).toBe(false);
  });

  it('rejects duplicate emails and weak passwords', async () => {
    const a = agent(t.app);
    expect((await a.post('/api/auth/register').send({ email: 'asha@example.com', password: 'a-strong-password', displayName: 'X' })).status).toBe(409);
    expect((await a.post('/api/auth/register').send({ email: 'new@example.com', password: 'short', displayName: 'X' })).status).toBe(400);
  });

  it('logs in with correct credentials only', async () => {
    const a = agent(t.app);
    expect((await a.post('/api/auth/login').send({ email: 'asha@example.com', password: 'wrong-password' })).status).toBe(401);
    expect((await a.post('/api/auth/login').send({ email: 'nobody@example.com', password: 'whatever-123' })).status).toBe(401);
    const ok = await a.post('/api/auth/login').send({ email: 'asha@example.com', password: 'a-strong-password' });
    expect(ok.status).toBe(200);
    expect((await a.get('/api/me')).status).toBe(200);
    await a.post('/api/auth/logout');
    expect((await a.get('/api/me')).status).toBe(401);
  });

  it('changes email and password, and signs out other devices', async () => {
    const a = await signUp(t.app, 'old@example.com');
    const other = agent(t.app);
    await other.post('/api/auth/login').send({ email: 'old@example.com', password: 'a-strong-password' });
    const change = (body: object) => a.put('/api/auth/account').send({ currentPassword: 'a-strong-password', email: 'old@example.com', newPassword: null, ...body });
    expect((await change({ currentPassword: 'wrong' })).status).toBe(400);
    expect((await change({ newPassword: 'short' })).status).toBe(400);
    expect((await change({ email: 'asha@example.com' })).status).toBe(409);
    expect((await change({ email: 'Mine@Example.com', newPassword: 'another-strong-one' })).status).toBe(204);
    expect((await a.get('/api/me')).body.profile.email).toBe('mine@example.com');
    expect((await other.get('/api/me')).status).toBe(401);
    const again = agent(t.app);
    expect((await again.post('/api/auth/login').send({ email: 'mine@example.com', password: 'a-strong-password' })).status).toBe(401);
    expect((await again.post('/api/auth/login').send({ email: 'mine@example.com', password: 'another-strong-one' })).status).toBe(200);
    expect((await request(t.app).put('/api/auth/account').set('Origin', 'http://localhost:5173').send({})).status).toBe(401);
  });

  it('requires authentication for user APIs and admin role for admin APIs', async () => {
    expect((await request(t.app).get('/api/opportunities')).status).toBe(401);
    const user = await signUp(t.app, 'plain@example.com');
    expect((await user.get('/api/admin/overview')).status).toBe(403);
    const admin = await signUp(t.app, 'admin@example.com', 'Admin');
    expect((await admin.get('/api/auth/session')).body.user.role).toBe('admin');
    expect((await admin.get('/api/admin/overview')).status).toBe(200);
  });

  it('blocks cross-origin state-changing requests (CSRF)', async () => {
    const res = await request(t.app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ email: 'asha@example.com', password: 'a-strong-password' });
    expect(res.status).toBe(403);
  });

  it('validates and saves profile & preferences, recomputing matches', async () => {
    const a = await signUp(t.app, 'prefs@example.com');
    const bad = await a.put('/api/me/preferences').send({ styles: ['not-a-style'] });
    expect(bad.status).toBe(400);
    const prefs = { preferredCities: ['Pune'], preferredStates: ['Maharashtra'], allIndia: false, onlineOnly: false, includeInternationalOnline: true, willingToTravel: false, styles: ['patriotic'], allStyles: false, participationTypes: ['solo'], feePreference: 'any', minPrizeInr: null, auditionMode: 'any' };
    const res = await a.put('/api/me/preferences').send(prefs);
    expect(res.status).toBe(200);
    expect(res.body.preferences.preferredCities).toEqual(['Pune']);
    const feed = await a.get('/api/opportunities?view=relevant');
    expect(feed.body.items[0].title).toMatch(/Vande Mataram/);
    expect(feed.body.items[0].match.score).toBeGreaterThanOrEqual(70);
  });
});
