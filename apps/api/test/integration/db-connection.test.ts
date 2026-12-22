import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb, type DbHandle } from '../../src/db/client';
import { TEST_DB } from '../helpers';

describe('lost database connections', () => {
  const open: DbHandle[] = [];
  afterEach(async () => {
    await Promise.all(open.splice(0).map((h) => h.close()));
  });
  const connect = (onLost?: (err: Error) => void) => {
    const h = createDb({ url: TEST_DB, max: 1 }, onLost);
    open.push(h);
    return h;
  };
  const pidOf = async (h: DbHandle) => (await h.db.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`)).rows[0]!.pid;

  it('survives an idle connection being dropped and reconnects', async () => {
    const onLost = vi.fn();
    const app = connect(onLost);
    const admin = connect();
    const pid = await pidOf(app);
    await admin.db.execute(sql`select pg_terminate_backend(${pid})`);
    await vi.waitFor(() => expect(onLost).toHaveBeenCalled());
    expect(await pidOf(app)).not.toBe(pid);
  });

  it('fails only the transaction when its connection is dropped midway', async () => {
    const app = connect(() => undefined);
    const admin = connect();
    await expect(
      app.db.transaction(async (tx) => {
        const { rows } = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
        await admin.db.execute(sql`select pg_terminate_backend(${rows[0]!.pid})`);
        await new Promise((r) => setTimeout(r, 200));
        await tx.execute(sql`select 1`);
      }),
    ).rejects.toThrow();
    expect(await pidOf(app)).toBeGreaterThan(0);
  });
});
