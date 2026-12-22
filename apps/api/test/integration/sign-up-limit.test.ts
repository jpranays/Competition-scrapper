import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { users } from '../../src/db/schema';
import { agent, createTestEnv, type TestEnv } from '../helpers';

let t: TestEnv;
beforeAll(async () => {
  t = await createTestEnv({ envOverrides: { MAX_USER_ACCOUNTS: '1', MAX_ADMIN_ACCOUNTS: '1' } });
});
afterAll(() => t.close());

const register = (email: string) => agent(t.app).post('/api/auth/register').send({ email, password: 'a-strong-password', displayName: 'X' });
const isOpen = async () => (await agent(t.app).get('/api/config')).body.signUpOpen;

describe('one admin and one user', () => {
  it('lets only one of several simultaneous sign-ups in, then closes', async () => {
    expect(await isOpen()).toBe(true);
    const results = await Promise.all(['a@example.com', 'b@example.com', 'c@example.com'].map((e) => register(e)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 403, 403]);
    expect(await isOpen()).toBe(false);
    const again = await register('d@example.com');
    expect(again.status).toBe(403);
    expect(again.body.error).toMatch(/closed/);
  });

  it('limits admins separately', async () => {
    expect((await register('admin@example.com')).status).toBe(201);
    t.ctx.env.ADMIN_EMAILS = 'second-admin@example.com';
    expect((await register('second-admin@example.com')).status).toBe(403);
  });

  it('opens again when the user account is locked', async () => {
    await t.ctx.db.update(users).set({ disabledAt: new Date() }).where(eq(users.role, 'user'));
    expect(await isOpen()).toBe(true);
    expect((await register('new@example.com')).status).toBe(201);
    expect(await isOpen()).toBe(false);
  });
});
