import { describe, expect, it } from 'vitest';
import { appLink, publicUrl } from '../../src/lib/links';
import { telegramHtml, telegramKeyboard } from '../../src/services/notifications/channels';

const buttons = (m: Parameters<typeof telegramKeyboard>[0]) => telegramKeyboard(m)?.inline_keyboard.flat().map((b) => ('url' in b ? b.url : b.text));

describe('links in alerts', () => {
  it('links to the app only once it has a public address', () => {
    expect(appLink('http://localhost:5173', '/opportunities/1')).toBeNull();
    expect(appLink('http://192.168.1.5:5173', '/x')).toBeNull();
    expect(appLink('https://surtaal.vercel.app/', '/opportunities/1')).toBe('https://surtaal.vercel.app/opportunities/1');
  });
  it('rejects links that would not open', () => {
    expect(publicUrl('javascript:alert(1)')).toBeNull();
    expect(publicUrl('forms.gle/abc')).toBeNull();
    expect(publicUrl(null)).toBeNull();
  });
  it('never sends Telegram a button it would refuse', () => {
    const msg = { title: 'T', body: 'B', appUrl: 'http://localhost:5173/x', registrationUrl: 'forms.gle/abc', competitionId: 'c1' };
    expect(buttons(msg)).toEqual(['⭐ Save']);
    expect(buttons({ ...msg, appUrl: 'https://a.example/x' })).toContain('https://a.example/x');
  });
  it('includes the original post', () => {
    expect(telegramHtml({ title: 'A & B', body: 'x', sourceUrl: 'https://www.instagram.com/p/1/?a=1&b=2' })).toContain('<a href="https://www.instagram.com/p/1/?a=1&amp;b=2">Original post</a>');
  });
});
