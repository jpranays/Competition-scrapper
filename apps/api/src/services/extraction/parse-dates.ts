import { asciiDigits } from '../../lib/normalize';

/**
 * Parser for the date formats that appear on Indian competition posters:
 *   "25 December 2026", "25th Dec, 2026", "9 & 10 January 2027", "Dec 25, 2026",
 *   "25/12/2026", "25-12-26", "25.12.2026", Hindi/Marathi month names and
 *   Devanagari digits ("२५ डिसेंबर २०२६").
 * Numeric dates are always read day-first (Indian convention).
 */

const MONTHS: Record<string, number> = {};
const add = (m: number, ...names: string[]) => names.forEach((n) => (MONTHS[n] = m));
add(1, 'january', 'jan', 'जनवरी', 'जानेवारी');
add(2, 'february', 'feb', 'फरवरी', 'फ़रवरी', 'फेब्रुवारी');
add(3, 'march', 'mar', 'मार्च');
add(4, 'april', 'apr', 'अप्रैल', 'एप्रिल');
add(5, 'may', 'मई', 'मे');
add(6, 'june', 'jun', 'जून');
add(7, 'july', 'jul', 'जुलाई', 'जुलै');
add(8, 'august', 'aug', 'अगस्त', 'ऑगस्ट');
add(9, 'september', 'sep', 'sept', 'सितंबर', 'सितम्बर', 'सप्टेंबर');
add(10, 'october', 'oct', 'अक्टूबर', 'ऑक्टोबर');
add(11, 'november', 'nov', 'नवंबर', 'नवम्बर', 'नोव्हेंबर');
add(12, 'december', 'dec', 'दिसंबर', 'दिसम्बर', 'डिसेंबर');

const MONTH_ALT = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

// Non-letter lookarounds that also work for Devanagari (where \b does not).
const L = '(?<![\\p{L}\\p{M}])';
const R = '(?![\\p{L}\\p{M}])';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const DAY_LIST = `${DAY}(?:\\s*(?:&|and|,|-|–|to|ते|से|व)\\s*${DAY})*`;
const YEAR = '(\\d{4}|\\d{2})';

const RE_DAY_MONTH = new RegExp(`${L}(${DAY_LIST})\\s*(?:of\\s+)?(${MONTH_ALT})${R}\\.?,?\\s*(?:${YEAR}(?!\\d))?`, 'giu');
const RE_MONTH_DAY = new RegExp(`${L}(${MONTH_ALT})${R}\\.?\\s+${DAY}(?:\\s*(?:&|and|-|–)\\s*${DAY})?,?\\s*(?:${YEAR}(?!\\d))?`, 'giu');
const RE_NUMERIC = /(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/g;

export interface ParsedDate {
  iso: string;
  index: number;
  raw: string;
  yearInferred: boolean;
  /** Position within a multi-day list ("9 & 10 January"): 0 for the first day. */
  groupIndex: number;
  groupSize: number;
}

function toIso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // e.g. 31 Feb
  return dt.toISOString().slice(0, 10);
}

function fullYear(y: string | undefined): number | null {
  if (!y) return null;
  const n = Number(y);
  return y.length === 2 ? 2000 + n : n;
}

/** If a year is missing, pick the next occurrence on/after (reference − 30 days). */
function inferYear(m: number, d: number, reference: string): number {
  const ref = new Date(`${reference}T00:00:00Z`);
  const floor = new Date(ref.getTime() - 30 * 86_400_000);
  let y = ref.getUTCFullYear();
  const candidate = new Date(Date.UTC(y, m - 1, d));
  if (candidate < floor) y += 1;
  return y;
}

export function parseDates(text: string, referenceDate: string): ParsedDate[] {
  const src = asciiDigits(text);
  const out: ParsedDate[] = [];
  const taken: [number, number][] = [];
  const overlaps = (s: number, e: number) => taken.some(([a, b]) => s < b && e > a);

  for (const m of src.matchAll(RE_DAY_MONTH)) {
    const start = m.index!;
    const end = start + m[0].length;
    const monthName = m[m.length - 2]!.toLowerCase();
    const month = MONTHS[monthName];
    if (!month) continue;
    const yearStr = m[m.length - 1];
    const days = [...m[1]!.matchAll(/(\d{1,2})(?:st|nd|rd|th)?/g)].map((d) => Number(d[1]));
    const year = fullYear(yearStr);
    days.forEach((day, i) => {
      const y = year ?? inferYear(month, day, referenceDate);
      const iso = toIso(y, month, day);
      if (iso) out.push({ iso, index: start, raw: m[0].trim(), yearInferred: year === null, groupIndex: i, groupSize: days.length });
    });
    taken.push([start, end]);
  }

  for (const m of src.matchAll(RE_MONTH_DAY)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const month = MONTHS[m[1]!.toLowerCase()];
    if (!month) continue;
    const days = [m[2], m[3]].filter(Boolean).map(Number);
    const year = fullYear(m[4]);
    days.forEach((day, i) => {
      const y = year ?? inferYear(month, day, referenceDate);
      const iso = toIso(y, month, day);
      if (iso) out.push({ iso, index: start, raw: m[0].trim(), yearInferred: year === null, groupIndex: i, groupSize: days.length });
    });
    taken.push([start, end]);
  }

  for (const m of src.matchAll(RE_NUMERIC)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (overlaps(start, end)) continue;
    const iso = toIso(fullYear(m[3])!, Number(m[2]), Number(m[1]));
    if (iso) out.push({ iso, index: start, raw: m[0], yearInferred: false, groupIndex: 0, groupSize: 1 });
  }

  return out.sort((a, b) => a.index - b.index || a.groupIndex - b.groupIndex);
}
