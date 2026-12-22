/** Formatting helpers shared by the web app, emails and the Telegram bot. */

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** ₹30,00,000 */
export function formatInr(amount: number | null | undefined): string | null {
  if (amount === null || amount === undefined) return null;
  return inr.format(amount);
}

/** ₹30 lakh / ₹1.5 crore / ₹5,000 */
export function formatInrCompact(amount: number | null | undefined): string | null {
  if (amount === null || amount === undefined) return null;
  if (amount >= 1_00_00_000) return `₹${trim(amount / 1_00_00_000)} crore`;
  if (amount >= 1_00_000) return `₹${trim(amount / 1_00_000)} lakh`;
  return inr.format(amount);
}

function trim(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/** "25 Dec 2026" from an ISO date (no timezone shifting). */
export function formatIsoDate(iso: string | null | undefined, opts: { withWeekday?: boolean } = {}): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(opts.withWeekday ? { weekday: 'short' } : {}),
  });
}

/** Whole days from `today` (ISO date) to `iso` (ISO date). Negative if in the past. */
export function daysUntil(iso: string, today: string): number {
  const a = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** Today's calendar date in India (Asia/Kolkata) as YYYY-MM-DD. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
