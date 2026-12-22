import nodemailer, { type Transporter } from 'nodemailer';
import { Api, InlineKeyboard, InputFile } from 'grammy';

export interface OutgoingMessage {
  title: string;
  /** Plain-text body (also used to derive HTML). */
  body: string;
  /** Optional link to the opportunity in the web app. */
  appUrl?: string | null;
  registrationUrl?: string | null;
  sourceUrl?: string | null;
  competitionId?: string | null;
  poster?: { data: Buffer; mimeType: string } | null;
}

export interface TelegramSender {
  send(chatId: string, msg: OutgoingMessage): Promise<void>;
  sendText(chatId: string, html: string, keyboard?: InlineKeyboard): Promise<void>;
  downloadFile(fileId: string, maxBytes: number): Promise<{ data: Buffer; path: string }>;
}

export interface EmailSender {
  send(to: string, msg: OutgoingMessage): Promise<void>;
}

export const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function telegramKeyboard(msg: OutgoingMessage): InlineKeyboard | undefined {
  const kb = new InlineKeyboard();
  let any = false;
  if (msg.registrationUrl) {
    kb.url('📝 Register', msg.registrationUrl);
    any = true;
  }
  if (msg.appUrl) {
    kb.url('🔎 Details', msg.appUrl);
    any = true;
  }
  if (msg.competitionId) {
    kb.row().text('⭐ Save', `save:${msg.competitionId}`);
    any = true;
  }
  return any ? kb : undefined;
}

export function createTelegramSender(token: string): TelegramSender {
  const api = new Api(token);
  return {
    async send(chatId, msg) {
      const html = `<b>${escapeHtml(msg.title)}</b>\n\n${escapeHtml(msg.body)}${msg.sourceUrl ? `\n\n<a href="${escapeHtml(msg.sourceUrl)}">Original source</a>` : ''}`;
      const reply_markup = telegramKeyboard(msg);
      if (msg.poster && msg.poster.mimeType.startsWith('image/') && html.length <= 1024) {
        await api.sendPhoto(chatId, new InputFile(msg.poster.data, 'poster.webp'), { caption: html, parse_mode: 'HTML', reply_markup });
      } else {
        await api.sendMessage(chatId, html.slice(0, 4000), { parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true } });
      }
    },
    async sendText(chatId, html, keyboard) {
      await api.sendMessage(chatId, html.slice(0, 4000), { parse_mode: 'HTML', reply_markup: keyboard, link_preview_options: { is_disabled: true } });
    },
    async downloadFile(fileId, maxBytes) {
      const file = await api.getFile(fileId);
      if (!file.file_path) throw new Error('Telegram did not return a file path');
      if (file.file_size && file.file_size > maxBytes) throw new Error('File too large');
      const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
      if (!res.ok) throw new Error(`Telegram file download failed: HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) throw new Error('File too large');
      return { data: buf, path: file.file_path };
    },
  };
}

export function createEmailSender(opts: { host: string; port: number; secure: boolean; user?: string; pass?: string; from: string; brandName: string }): EmailSender {
  const transport: Transporter = nodemailer.createTransport({
    host: opts.host,
    port: opts.port,
    secure: opts.secure,
    auth: opts.user ? { user: opts.user, pass: opts.pass } : undefined,
  });
  return {
    async send(to, msg) {
      const links = [
        msg.registrationUrl ? `<a href="${escapeHtml(msg.registrationUrl)}">Register</a>` : null,
        msg.appUrl ? `<a href="${escapeHtml(msg.appUrl)}">View details</a>` : null,
        msg.sourceUrl ? `<a href="${escapeHtml(msg.sourceUrl)}">Original source</a>` : null,
      ].filter(Boolean);
      const html = `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;color:#1c1917">
<h2 style="font-size:18px;margin:0 0 12px">${escapeHtml(msg.title)}</h2>
<p style="white-space:pre-line;line-height:1.5">${escapeHtml(msg.body)}</p>
<p>${links.join(' · ')}</p>
<p style="color:#78716c;font-size:12px">You receive this because notifications are enabled in your ${escapeHtml(opts.brandName)} settings.</p></div>`;
      await transport.sendMail({
        from: opts.from,
        to,
        subject: `${opts.brandName}: ${msg.title}`.slice(0, 200),
        text: `${msg.title}\n\n${msg.body}\n\n${[msg.registrationUrl, msg.appUrl, msg.sourceUrl].filter(Boolean).join('\n')}`,
        html,
      });
    },
  };
}
