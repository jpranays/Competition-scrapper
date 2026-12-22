import {
  emptyExtraction,
  extractionSchema,
  findCity,
  normaliseState,
  type Extraction,
  type FieldProvenance,
} from '@surtaal/shared';
import { asciiDigits, normalizeEmail, normalizePhone, normalizeUrl, titleTokens, uniq } from '../../lib/normalize';
import { extractHeuristically } from './heuristic';
import { parseAmounts } from './parse-money';
import { parseDates } from './parse-dates';

/**
 * Turns untrusted model output into a validated, grounded Extraction:
 *   1. coerce loosely-typed values into the schema's shapes;
 *   2. validate with zod, nulling out any field that still fails;
 *   3. ground facts against the source text — contact details and URLs that do not
 *      literally appear in the source are removed (never invented); dates/amounts
 *      that cannot be found are kept but marked "inferred";
 *   4. compute per-field provenance and an overall confidence score.
 */

export interface FinalizeContext {
  /** Text we obtained independently of the model (page text, OCR, user-pasted text). */
  sourceText?: string | null;
  /** Links found on the source page, plus the source URL itself. */
  knownUrls?: string[];
  referenceDate: string;
}

export interface FinalizedExtraction {
  extraction: Extraction;
  provenance: Record<string, FieldProvenance>;
  confidence: number;
  issues: string[];
  validated: boolean;
}

type Shape = unknown;

function coerceTo(template: Shape, value: unknown, path: string, issues: string[]): unknown {
  if (Array.isArray(template)) {
    if (value === null || value === undefined) return [];
    if (!Array.isArray(value)) return typeof value === 'string' && value.trim() ? [value.trim()] : [];
    return value;
  }
  if (template !== null && typeof template === 'object') {
    const src = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
    const out: Record<string, unknown> = {};
    for (const [k, t] of Object.entries(template as Record<string, unknown>)) out[k] = coerceTo(t, src[k], path ? `${path}.${k}` : k, issues);
    return out;
  }
  if (typeof template === 'boolean') {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return template;
  }
  if (typeof template === 'number') {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
    return 0;
  }
  // template is null → nullable scalar: string | number | boolean | null
  if (value === undefined || value === '' || value === 'null' || value === 'N/A' || value === 'unknown') return null;
  return value;
}

function getAt(obj: unknown, path: (string | number | symbol)[]): unknown {
  return path.reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<PropertyKey, unknown>)[k] : undefined), obj);
}
function setAt(obj: unknown, path: (string | number | symbol)[], value: unknown) {
  const parent = getAt(obj, path.slice(0, -1));
  if (parent && typeof parent === 'object') (parent as Record<PropertyKey, unknown>)[path.at(-1)!] = value;
}

const DATE_FIELDS = ['registration.opens_on', 'registration.deadline', 'final_event.date'];

function fixDates(ex: Record<string, any>, referenceDate: string, issues: string[]) {
  const fix = (v: unknown, path: string) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    if (typeof v === 'string') {
      const hit = parseDates(v, referenceDate)[0];
      if (hit) return hit.iso;
    }
    issues.push(`${path}: unparseable date "${String(v).slice(0, 40)}" dropped`);
    return null;
  };
  for (const p of DATE_FIELDS) setAt(ex, p.split('.'), fix(getAt(ex, p.split('.')), p));
  if (Array.isArray(ex.rounds)) {
    ex.rounds.forEach((r: Record<string, unknown>, i: number) => {
      if (!r || typeof r !== 'object') return;
      r.start_date = fix(r.start_date, `rounds.${i}.start_date`);
      r.end_date = fix(r.end_date, `rounds.${i}.end_date`);
    });
  }
}

function fixAmount(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v >= 0 ? v : null;
  if (typeof v === 'string') {
    const parsed = parseAmounts(v.includes('₹') || /rs|inr|lakh|crore/i.test(v) ? v : `₹${v}`)[0];
    return parsed?.amount ?? null;
  }
  return null;
}

/** Coerce + validate. Fields that fail validation are reset to null/[] rather than failing the whole record. */
export function coerceExtraction(raw: unknown, referenceDate: string): { extraction: Extraction; issues: string[]; validated: boolean } {
  const issues: string[] = [];
  const template = emptyExtraction();
  const candidate = coerceTo(template, raw, '', issues) as Record<string, any>;
  // Rounds are an array of objects; coerce each element against the round template.
  const roundTemplate = { round_number: null, name: null, kind: null, mode: null, start_date: null, end_date: null, venue: null, city: null, online_platform: null, submission_requirements: null, song_duration: null, notes: null };
  candidate.rounds = (Array.isArray(candidate.rounds) ? candidate.rounds : []).slice(0, 20).map((r: unknown) => coerceTo(roundTemplate, r, 'rounds', issues));
  candidate.evidence = (Array.isArray(candidate.evidence) ? candidate.evidence : []).filter(
    (e: any) => e && typeof e.field === 'string' && typeof e.quote === 'string' && (e.kind === 'stated' || e.kind === 'inferred'),
  ).slice(0, 40);
  fixDates(candidate, referenceDate, issues);
  candidate.registration.fee_inr = fixAmount(candidate.registration.fee_inr);
  candidate.prizes.total_prize_inr = fixAmount(candidate.prizes.total_prize_inr);
  if (typeof candidate.overall_confidence !== 'number' || candidate.overall_confidence > 1) {
    candidate.overall_confidence = typeof candidate.overall_confidence === 'number' && candidate.overall_confidence <= 100 ? candidate.overall_confidence / 100 : 0.5;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const parsed = extractionSchema.safeParse(candidate);
    if (parsed.success) return { extraction: parsed.data, issues, validated: issues.length === 0 };
    for (const issue of parsed.error.issues) {
      const path = issue.path;
      const parentPath = path.slice(0, -1);
      const parent = getAt(candidate, parentPath);
      if (Array.isArray(parent)) {
        // Drop a bad array element (e.g. an unknown style value)
        parent.splice(Number(path.at(-1)), 1);
      } else {
        const current = getAt(candidate, path);
        setAt(candidate, path, Array.isArray(current) ? [] : typeof current === 'boolean' ? false : null);
      }
      issues.push(`${path.join('.')}: ${issue.message}`);
    }
  }
  issues.push('extraction could not be validated; falling back to empty record');
  return { extraction: emptyExtraction(), issues, validated: false };
}

/** Ground the extraction in the source text and score it. */
export function finalizeExtraction(raw: unknown, ctx: FinalizeContext): FinalizedExtraction {
  const { extraction: ex, issues, validated } = coerceExtraction(raw, ctx.referenceDate);
  const corpus = [ctx.sourceText ?? '', ex.original_text ?? ''].join('\n');
  const facts = extractHeuristically(corpus, ctx.referenceDate, ctx.knownUrls ?? []).facts;
  const corpusDigits = asciiDigits(corpus).replace(/\D/g, '');
  const corpusLower = corpus.toLowerCase();
  const provenance: Record<string, FieldProvenance> = {};
  const evidenceKind = new Map(ex.evidence.map((e) => [e.field, e.kind]));
  const mark = (field: string, grounded: boolean) => {
    provenance[field] = grounded && evidenceKind.get(field) !== 'inferred' ? 'stated' : 'inferred';
  };
  let checks = 0;
  let grounded = 0;
  const check = (ok: boolean) => {
    checks++;
    if (ok) grounded++;
    return ok;
  };
  const hasCorpus = corpus.trim().length > 20;

  // Contacts: must literally appear in the source. Never keep invented contact details.
  const phones = uniq(ex.registration.phones.map(normalizePhone).filter((p): p is string => !!p));
  ex.registration.phones = phones.filter((p) => {
    const ok = hasCorpus && (facts.phones.has(p) || corpusDigits.includes(p));
    if (!check(ok)) issues.push(`registration.phones: ${p} not found in source; removed`);
    return ok;
  });
  if (ex.registration.phones.length) provenance['registration.phones'] = 'stated';

  const emails = uniq(ex.registration.emails.map(normalizeEmail).filter((e): e is string => !!e));
  ex.registration.emails = emails.filter((e) => {
    const ok = hasCorpus && corpusLower.includes(e);
    if (!check(ok)) issues.push(`registration.emails: ${e} not found in source; removed`);
    return ok;
  });
  if (ex.registration.emails.length) provenance['registration.emails'] = 'stated';

  if (ex.registration.url) {
    const target = normalizeUrl(/^https?:/i.test(ex.registration.url) ? ex.registration.url : `https://${ex.registration.url}`);
    const known = new Set(facts.urls.map(normalizeUrl).filter(Boolean));
    const ok = !!target && (known.has(target) || corpusLower.includes(target.split('?')[0]!));
    if (!check(ok)) {
      issues.push('registration.url: not present in source; removed (links are never invented)');
      ex.registration.url = null;
    } else provenance['registration.url'] = 'stated';
  }

  // Dates & amounts: keep but flag when not found verbatim.
  const dateFields: [string, string | null][] = [
    ['registration.deadline', ex.registration.deadline],
    ['registration.opens_on', ex.registration.opens_on],
    ['final_event.date', ex.final_event.date],
  ];
  for (const [field, value] of dateFields) if (value) mark(field, check(facts.dates.has(value)));
  ex.rounds.forEach((r, i) => {
    if (r.start_date) mark(`rounds.${i}.start_date`, check(facts.dates.has(r.start_date)));
    if (r.end_date) mark(`rounds.${i}.end_date`, check(facts.dates.has(r.end_date)));
  });
  if (ex.prizes.total_prize_inr !== null) mark('prizes.total_prize_inr', check(facts.amounts.includes(ex.prizes.total_prize_inr)));
  if (ex.registration.fee_inr !== null && ex.registration.fee_inr > 0) mark('registration.fee_inr', check(facts.amounts.includes(ex.registration.fee_inr)));
  else if (ex.registration.fee_inr === 0) mark('registration.fee_inr', check(/free|no\s+fee|निःशुल्क|मोफत|मुफ्त/iu.test(corpus)));

  if (ex.title) {
    const toks = titleTokens(ex.title);
    const found = toks.filter((t) => corpusLower.includes(t)).length;
    mark('title', check(toks.length === 0 || found / toks.length >= 0.6));
  }
  if (ex.organizer) mark('organizer', check(corpusLower.includes(ex.organizer.toLowerCase().slice(0, 12))));
  if (ex.eligibility.min_age !== null || ex.eligibility.max_age !== null) {
    const ages = [ex.eligibility.min_age, ex.eligibility.max_age].filter((a): a is number => a !== null);
    mark('eligibility.age', check(ages.every((a) => new RegExp(`(?<!\\d)${a}(?!\\d)`).test(asciiDigits(corpus)))));
  }

  // Location normalisation
  const city = findCity(ex.location.city) ?? findCity(ex.final_event.city);
  if (city) {
    ex.location.city = city.name;
    ex.location.state ??= city.state;
  }
  ex.location.state = normaliseState(ex.location.state);
  if (ex.location.city) mark('location.city', check(corpusLower.includes(ex.location.city.toLowerCase()) || !!city));

  // Sanity: age range and date ordering
  if (ex.eligibility.min_age !== null && ex.eligibility.max_age !== null && ex.eligibility.min_age > ex.eligibility.max_age) {
    issues.push('eligibility: min_age > max_age; ages cleared');
    ex.eligibility.min_age = null;
    ex.eligibility.max_age = null;
  }
  if (ex.registration.deadline && ex.final_event.date && ex.registration.deadline > ex.final_event.date) {
    issues.push('registration.deadline is after the finale date; flagged for review');
    provenance['registration.deadline'] = 'inferred';
  }

  const groundRatio = checks ? grounded / checks : 0.5;
  const completeness =
    [ex.title, ex.registration.deadline ?? ex.rounds[0]?.end_date ?? ex.final_event.date, ex.registration.phones[0] ?? ex.registration.emails[0] ?? ex.registration.url, ex.location.city ?? (ex.location.mode === 'online' ? 'online' : null)].filter(Boolean).length / 4;
  const modelConfidence = Math.max(0, Math.min(1, ex.overall_confidence));
  const confidence = Math.round((modelConfidence * 0.5 + groundRatio * 0.3 + completeness * 0.2) * 100) / 100;
  ex.overall_confidence = confidence;

  return { extraction: ex, provenance, confidence, issues, validated: validated && issues.length === 0 };
}
