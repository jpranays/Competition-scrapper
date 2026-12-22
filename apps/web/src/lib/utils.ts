import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { daysUntil, todayInIndia } from '@surtaal/shared';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type Urgency = 'closed' | 'today' | 'urgent' | 'soon' | 'open' | 'unknown';

export function deadlineInfo(deadline: string | null, today = todayInIndia()): { days: number | null; urgency: Urgency; label: string } {
  if (!deadline) return { days: null, urgency: 'unknown', label: 'Deadline not stated' };
  const d = daysUntil(deadline, today);
  if (d < 0) return { days: d, urgency: 'closed', label: 'Registration closed' };
  if (d === 0) return { days: 0, urgency: 'today', label: 'Closes today' };
  if (d <= 3) return { days: d, urgency: 'urgent', label: d === 1 ? 'Closes tomorrow' : `Closes in ${d} days` };
  if (d <= 7) return { days: d, urgency: 'soon', label: `Closes in ${d} days` };
  return { days: d, urgency: 'open', label: `${d} days left` };
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.round(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export const PLATFORM_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  youtube: 'YouTube',
  telegram: 'Telegram',
  website: 'Website',
  web_search: 'Web search',
  rss: 'Event feed',
  manual: 'Submitted',
  whatsapp: 'WhatsApp',
  other: 'Other',
};

export function greeting(name: string): string {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()));
  const part = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}, ${name.split(' ')[0]}`;
}
