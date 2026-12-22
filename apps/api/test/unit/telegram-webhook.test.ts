import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { registerWebhook, webhookSecret } from '../../src/telegram/bot';

describe('telegram webhook', () => {
  it('turns any configured secret into one Telegram accepts', () => {
    const s = webhookSecret('ab/cd+ef/gh==');
    expect(s).toMatch(/^[A-Za-z0-9_-]{1,256}$/);
    expect(webhookSecret('ab/cd+ef/gh==')).toBe(s);
    expect(webhookSecret('other')).not.toBe(s);
  });

  it('retries instead of crashing, and logs no secrets', async () => {
    vi.useFakeTimers();
    try {
      const lines: string[] = [];
      const logger = pino({ level: 'info' }, { write: (l: string) => void lines.push(l) });
      const setWebhook = vi.fn().mockRejectedValueOnce(Object.assign(new Error('Bad Request'), { payload: { secret_token: 'top-secret' } })).mockResolvedValue(true);
      await registerWebhook({ api: { setWebhook } } as never, 'https://a.example/hook', 'top-secret', logger, 1000);
      expect(setWebhook).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(setWebhook).toHaveBeenCalledTimes(2);
      expect(lines.join()).toContain('webhook registered');
      expect(lines.join()).not.toContain('top-secret');
    } finally {
      vi.useRealTimers();
    }
  });
});
