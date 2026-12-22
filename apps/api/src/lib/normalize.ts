/** Text normalisation helpers used by extraction, dedupe and search. */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

export function asciiDigits(input: string): string {
  return input.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)));
}

/** Words that carry no identity for a competition name. */
const TITLE_STOPWORDS = new Set([
  'the', 'a', 'an', 'and', '&', 'of', 'for', 'in', 'at', 'on', 'by', 'with', 'to',
  'singing', 'singer', 'singers', 'vocal', 'music', 'musical', 'competition', 'competitions', 'contest',
  'audition', 'auditions', 'talent', 'hunt', 'season', 'edition', 'presents', 'present', 'grand', 'open',
  'online', 'offline', 'national', 'level', 'all', 'india', 'registration', 'registrations', 'now',
  'स्पर्धा', 'प्रतियोगिता', 'गायन', 'संगीत',
]);

/** Lowercase, strip punctuation/emoji, collapse whitespace, keep all scripts. */
export function basicNormalize(input: string): string {
  return asciiDigits(input)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Identity-bearing tokens of a competition title (stopwords & years removed). */
export function titleTokens(title: string): string[] {
  return basicNormalize(title)
    .split(' ')
    .filter((t) => t.length > 1 && !TITLE_STOPWORDS.has(t) && !/^(19|20)\d\d$/.test(t) && !/^\d+(st|nd|rd|th)$/.test(t));
}

export function normalizeTitle(title: string): string {
  return titleTokens(title).join(' ');
}

const ORG_SUFFIXES = /\b(pvt|private|ltd|limited|llp|trust|foundation|society|academy|institute|org|organisation|organization|inc)\b/g;
export function normalizeOrganizer(name: string): string {
  return basicNormalize(name).replace(ORG_SUFFIXES, ' ').replace(/\s+/g, ' ').trim();
}

/** Normalise an Indian phone number to its 10 significant digits, or null if not plausible. */
export function normalizePhone(raw: string): string | null {
  const digits = asciiDigits(raw).replace(/\D/g, '');
  let d = digits;
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length !== 10) return null;
  return d;
}

export function normalizeEmail(raw: string): string | null {
  const e = raw.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|igsh$|igshid$|si$|ref$|ref_src$|mc_|_ga$)/i;

/** Canonical form of a URL for equality checks (no tracking params, no fragment, no trailing slash). */
export function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    u.hostname = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
    for (const key of [...u.searchParams.keys()]) if (TRACKING_PARAMS.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    let s = `${u.hostname}${u.port ? `:${u.port}` : ''}${u.pathname.replace(/\/+$/, '')}`;
    const qs = u.searchParams.toString();
    if (qs) s += `?${qs}`;
    return s;
  } catch {
    return null;
  }
}

export function slugify(input: string, maxLength = 60): string {
  const base = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');
  return base || 'competition';
}

export function jaccard<T>(a: Iterable<T>, b: Iterable<T>): number {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size === 0 && sb.size === 0) return 0;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / (sa.size + sb.size - inter);
}

function trigrams(s: string): Set<string> {
  const padded = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

/** pg_trgm-style similarity (0..1) between two normalised strings. */
export function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  return jaccard(trigrams(a), trigrams(b));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function uniq<T>(items: Iterable<T>): T[] {
  return [...new Set(items)];
}
