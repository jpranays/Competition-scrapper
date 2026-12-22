import {
  emptyExtraction,
  findCity,
  INDIAN_CITIES,
  type Extraction,
  type ExtractedRound,
  type ParticipationType,
  type SingingStyle,
} from '@surtaal/shared';
import { asciiDigits, normalizeEmail, normalizePhone, uniq } from '../../lib/normalize';
import { parseDates, type ParsedDate } from './parse-dates';
import { parseAmounts } from './parse-money';

/**
 * Deterministic, rule-based extractor. Used:
 *  1. as the fallback when no AI provider is configured or the AI call fails;
 *  2. to ground AI output (anything the AI reports must be findable in the source);
 *  3. as a cheap relevance pre-filter before spending AI calls during discovery.
 * It only reports what is literally present in the text.
 */

const SINGING_TERMS = /(sing(ing|er|ers)?|vocal(ist)?s?|gayan|गायन|गायक|गीत|karaoke|idol|playback|bhajan|ghazal|गझल|ग़ज़ल|qawwali|सूर|सुर|sur\s?taal|antakshari|अंताक्षरी)/iu;
const OPPORTUNITY_TERMS = /(competition|contest|audition|talent\s*hunt|championship|स्पर्धा|प्रतियोगिता|ऑडिशन|spardha|pratiyogita|registrations?\s+open|register\s+now|entries\s+invited)/iu;

const STYLE_PATTERNS: [SingingStyle, RegExp][] = [
  ['bollywood_playback', /(bollywood|playback|filmi|film\s+songs?|hindi\s+film|चित्रपट\s*गीत|फिल्मी)/iu],
  ['hindustani_classical', /(hindustani|khayal|ख्याल|हिंदुस्तानी)/iu],
  ['carnatic_classical', /(carnatic|कर्नाटक\s*संगीत)/iu],
  ['semi_classical', /(semi[-\s]?classical|natya\s*sangeet|नाट्यसंगीत|नाट्य\s*संगीत|thumri|ठुमरी|dadra)/iu],
  ['indian_classical', /(indian\s+classical|classical\s+(vocal|music|singing)|शास्त्रीय)/iu],
  ['ghazal', /(ghazal|गझल|ग़ज़ल|गजल)/iu],
  ['bhajan_devotional', /(bhajan|devotional|bhakti|abhang|भजन|भक्ती|भक्ति|अभंग)/iu],
  ['marathi', /(marathi|मराठी)/iu],
  ['western_pop', /(western|pop\s+(music|songs?)|english\s+songs?|rock)/iu],
  ['folk', /(folk|lok\s*geet|लोकगीत|lavani|लावणी)/iu],
  ['sufi', /(sufi|qawwali|सूफी|कव्वाली)/iu],
  ['patriotic', /(patriotic|desh\s*bhakti|देशभक्ती|देशभक्ति|vande\s*mataram|वंदे\s*मातरम्?)/iu],
];

const PARTICIPATION_PATTERNS: [ParticipationType, RegExp][] = [
  ['solo', /(solo|एकल|individual)/iu],
  ['duet', /(duet|duo|युगल)/iu],
  ['group', /(group|band|choir|समूह|ग्रुप)/iu],
];

const KW = {
  deadline: /((submit|upload|send)[^.\n]{0,30}\b(by|before|till|until)|last\s+date|deadline|register\s+(by|before)|registration\s+(closes|ends|till|until)|submit(ted)?\s+(by|before)|send\s+(your\s+)?(video|entr(y|ies))|before|till|until|अंतिम\s*(तारीख|तिथि|दिनांक)|शेवटची\s*तारीख|पर्यंत|तक)/iu,
  opens: /(registration\s+(starts|opens|begins)|starts?\s+from|from)/iu,
  finale: /(grand\s+finale|finale|final\s+round|महाअंतिम|अंतिम\s*फेरी|ग्रँड\s*फिनाले)/iu,
  round: /(round\s*(\d+|i{1,3}|one|two|three)|audition|फेरी|ऑडिशन|preliminary|semi[-\s]?final|quarter[-\s]?final)/iu,
  prize: /(prize|reward|winner|cash|award|पारितोषिक|बक्षीस|इनाम|पुरस्कार)/iu,
  fee: /(fee|fees|charges?|शुल्क|फी|प्रवेश\s*मूल्य)/iu,
  free: /(free\s+(entry|registration)|(entry|registration)\s+is\s+free|no\s+(entry|registration)\s+fee|निःशुल्क|नि:शुल्क|मोफत|मुफ्त)/iu,
  organizer: /(organi[sz]ed\s+by|presented\s+by|hosted\s+by|आयोजक|आयोजित|आयोजन)\s*[:\-–]?\s*(.+)/iu,
  venue: /((college|hall|auditorium|rang\s*mandir|natya\s*gruha|natyagruha|theatre|theater|bhavan|bhawan|sabhagruha|stadium|ground|club|school|university|सभागृह|नाट्यगृह|रंगमंदिर|महाविद्यालय|भवन))/iu,
  certificate: /(certificate|प्रमाणपत्र)/iu,
};

const RE_PHONE = /(?<![\d])(?:\+?91[\s-]?|0)?[6-9]\d{2}[\s-]?\d{2}[\s-]?\d{5}(?!\d)|(?<![\d])(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;
const RE_EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const RE_URL = /\b((?:https?:\/\/|www\.)[^\s<>"')]+|(?:forms\.gle|bit\.ly|tinyurl\.com|linktr\.ee)\/[^\s<>"')]+)/gi;
const REGISTRATION_URL_HINT = /(forms\.gle|docs\.google\.com\/forms|form|register|registration|signup|sign-up|apply|townscript|insider\.in|bookmyshow|allevents|unstop|eventbrite|linktr\.ee)/i;

const AGE_RANGE = /(?:age|वय|वयोगट|aged?)[^\d\n]{0,20}(\d{1,2})\s*(?:-|–|to|ते|से)\s*(\d{1,2})|(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*(?:years|yrs)/iu;
const AGE_MIN = /(?:above|minimum\s+age|min(?:imum)?\.?\s*age|over)\s*(\d{1,2})|(\d{1,2})\s*\+\s*(?:years|yrs|age)?|(\d{1,2})\s*(?:years|yrs)\s*(?:and\s+above|&\s*above|or\s+older)/i;
const AGE_MAX = /(?:below|under|up\s*to|maximum\s+age|max(?:imum)?\.?\s*age)\s*(\d{1,2})\s*(?:years|yrs)?/i;

function lines(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Score 0..1 of how likely the text announces a singing opportunity. */
export function singingRelevance(text: string): number {
  const t = text.slice(0, 20_000);
  let score = 0;
  if (SINGING_TERMS.test(t)) score += 0.5;
  if (OPPORTUNITY_TERMS.test(t)) score += 0.35;
  if (KW.deadline.test(t) || /register|registration|नोंदणी|पंजीकरण/iu.test(t)) score += 0.1;
  if (KW.prize.test(t)) score += 0.05;
  return Math.min(1, score);
}

/**
 * Keyword context immediately preceding a match: the current clause (cut at sentence
 * punctuation or a line break). If the match starts a line, the previous line is used
 * ("Grand Finale:\n17 January 2027").
 */
function contextBefore(text: string, index: number, width = 80): string {
  const before = text.slice(Math.max(0, index - width), index);
  const cut = Math.max(before.lastIndexOf('\n'), before.search(/[.!?|•;]\s[^.!?|•;]*$/));
  const clause = cut >= 0 ? before.slice(cut + 1) : before;
  if (clause.trim().length > 2) return clause;
  const prevLineEnd = before.lastIndexOf('\n');
  const prevLineStart = before.lastIndexOf('\n', prevLineEnd - 1);
  return prevLineEnd > 0 ? before.slice(prevLineStart + 1, prevLineEnd) : clause;
}

function lineAt(text: string, index: number): string {
  const s = text.lastIndexOf('\n', index - 1) + 1;
  const e = text.indexOf('\n', index);
  return text.slice(s, e === -1 ? undefined : e);
}

function detectMode(t: string): 'online' | 'offline' | 'hybrid' | null {
  const online = /(online|google\s*meet|zoom|video\s+(submission|entry|entries)|send\s+(your\s+)?video|whatsapp\s+video|ऑनलाईन|ऑनलाइन)/iu.test(t);
  const offline = /(offline|in[-\s]person|venue|ऑफलाईन|ऑफलाइन)/iu.test(t) || KW.venue.test(t);
  if (online && offline) return 'hybrid';
  if (online) return 'online';
  if (offline) return 'offline';
  return null;
}

function detectCities(t: string): { name: string; state: string }[] {
  const found: { name: string; state: string; index: number }[] = [];
  const lower = t.toLowerCase();
  for (const c of INDIAN_CITIES) {
    for (const alias of [c.name.toLowerCase(), ...c.aliases]) {
      const re = new RegExp(`(?<![\\p{L}\\p{M}])${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{M}])`, 'iu');
      const m = re.exec(lower);
      if (m) found.push({ name: c.name, state: c.state, index: m.index });
    }
  }
  found.sort((a, b) => a.index - b.index);
  const seen = new Set<string>();
  return found.filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)));
}

/** A line that reads like words (not OCR noise, links, separators or numbers). */
function titleLike(l: string): boolean {
  if (l.length < 6 || l.length > 120 || /https?:\/\/|www\.|@/.test(l) || /^[-=_*#]{2,}/.test(l) || /^\+?\d[\d\s/-]+$/.test(l)) return false;
  const letters = (l.match(/[\p{L}\p{M}]/gu) ?? []).length;
  const words = l.split(/\s+/).filter((w) => /[\p{L}]{3,}/u.test(w));
  return letters / l.replace(/\s/g, '').length >= 0.6 && words.length >= 2;
}

function guessTitle(allLines: string[]): string | null {
  const ls = allLines.slice(0, 15).filter(titleLike);
  const candidates = ls.slice(0, 6);
  if (candidates.length === 0) return null;
  const first = candidates[0]!;
  const second = candidates[1];
  // "GenZ Sampurna Vande Mataram" + "Singing and Music Competition"
  if (!OPPORTUNITY_TERMS.test(first) && second && OPPORTUNITY_TERMS.test(second) && second.length < 70) {
    return `${first} – ${second}`;
  }
  const withTerm = candidates.find((l) => OPPORTUNITY_TERMS.test(l)) ?? first;
  // Page titles ("Register | Gen Z … Competition 2027") and one-line captions: keep the
  // segment that names the competition, not navigation words.
  const segments = withTerm.split(/(?<=[!?])\s+|\.\s+|\s+[|•–-]\s+(?=[A-Z0-9])/).map((x) => x.trim()).filter((x) => x.length >= 6);
  const named = segments.filter((x) => OPPORTUNITY_TERMS.test(x)).sort((a, b) => b.length - a.length)[0];
  const clause = named ?? segments[0];
  return clause ? clause.replace(/[!.]+$/, '') : withTerm;
}

/** One entry per round number, combining the details OCR scattered across columns. */
function consolidateRounds(rounds: ExtractedRound[]): ExtractedRound[] {
  const byNumber = new Map<number, ExtractedRound>();
  const informative = (r: ExtractedRound) => [r.start_date, r.end_date, r.venue, r.online_platform, r.mode].filter(Boolean).length;
  for (const r of rounds) {
    const key = r.round_number ?? byNumber.size + 1;
    const prev = byNumber.get(key);
    if (!prev) {
      byNumber.set(key, { ...r });
      continue;
    }
    const [keep, other] = informative(r) > informative(prev) ? [{ ...r }, prev] : [prev, r];
    keep.start_date ??= other.start_date;
    keep.end_date ??= other.end_date;
    keep.venue ??= other.venue;
    keep.city ??= other.city;
    keep.online_platform ??= other.online_platform;
    keep.submission_requirements ??= other.submission_requirements;
    if (keep.mode && other.mode && keep.mode !== other.mode) keep.mode = 'hybrid';
    else keep.mode ??= other.mode;
    byNumber.set(key, keep);
  }
  // A round that is still empty carries no information.
  return [...byNumber.values()].filter((r) => informative(r) > 0).sort((a, b) => (a.round_number ?? 99) - (b.round_number ?? 99));
}

/** Trim OCR debris at the edges of a line: 1–2 character tokens and tokens in a different script. */
export function cleanOcrLine(line: string): string {
  const tokens = line.trim().split(/\s+/);
  const latin = tokens.filter((t) => /[A-Za-z]{3,}/.test(t)).length;
  const wordy = tokens.filter((t) => /[\p{L}\p{M}]{2,}/u.test(t)).length;
  const foreign = (t: string) => latin > wordy / 2 && /[\u0900-\u097F]/.test(t) && !/[A-Za-z]/.test(t);
  const junk = (t: string) => t.replace(/[^\p{L}\p{N}]/gu, '').length <= 1 || foreign(t);
  while (tokens.length > 1 && junk(tokens[0]!)) tokens.shift();
  while (tokens.length > 1 && junk(tokens.at(-1)!)) tokens.pop();
  return tokens.join(' ').replace(/[\s|,;:-]+$/, '');
}

export interface HeuristicResult {
  extraction: Extraction;
  relevance: number;
  dates: ParsedDate[];
  /** Normalised facts found in the text, used for grounding AI output. */
  facts: { phones: Set<string>; emails: Set<string>; urls: string[]; dates: Set<string>; amounts: number[] };
}

export function extractHeuristically(text: string, referenceDate: string, knownUrls: string[] = []): HeuristicResult {
  const src = asciiDigits(text ?? '');
  const ls = lines(src);
  const ex = emptyExtraction();
  const relevance = singingRelevance(src);

  ex.original_text = text?.trim() ? text.trim().slice(0, 20_000) : null;
  ex.is_singing_opportunity = relevance >= 0.5;
  ex.relevance_reason = ex.is_singing_opportunity
    ? 'Text mentions singing together with a competition/audition or registration.'
    : 'Text does not clearly announce a singing competition or audition.';

  // Contacts
  const phones = uniq([...src.matchAll(RE_PHONE)].map((m) => normalizePhone(m[0])).filter((p): p is string => !!p));
  const emails = uniq([...src.matchAll(RE_EMAIL)].map((m) => normalizeEmail(m[0])).filter((e): e is string => !!e));
  const urls = uniq(
    [...src.matchAll(RE_URL)]
      .map((m) => m[1]!.replace(/[.,;:!]+$/, ''))
      .map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)),
  );
  ex.registration.phones = phones;
  ex.registration.emails = emails;
  const regUrl = urls.find((u) => REGISTRATION_URL_HINT.test(u));
  ex.registration.url = regUrl ?? null;

  // Dates in context
  const dates = parseDates(src, referenceDate);
  const finaleDates: string[] = [];
  const deadlineDates: string[] = [];
  const openDates: string[] = [];
  for (const d of dates) {
    const ctx = contextBefore(src, d.index);
    if (KW.finale.test(ctx)) finaleDates.push(d.iso);
    else if (KW.deadline.test(ctx) || (/पर्यंत|तक/u.test(src.slice(d.index, d.index + d.raw.length + 12)))) deadlineDates.push(d.iso);
    else if (KW.opens.test(ctx)) openDates.push(d.iso);
  }
  ex.registration.deadline = deadlineDates[0] ?? null;
  ex.registration.opens_on = openDates[0] ?? null;
  ex.final_event.date = finaleDates[0] ?? null;

  // Rounds: a header line ("Round 2 – …", "Online audition") plus the lines under it,
  // up to the next round/finale header. Same-numbered rounds on the same dates (an
  // offline and an online option side by side) are merged into one hybrid round.
  const rounds: ExtractedRound[] = [];
  const isHeader = (l: string) => /round\s*(\d+|i{1,3}|one|two|three)/i.test(l) || KW.finale.test(l);
  let lastRoundLine = -10;
  ls.forEach((l, i) => {
    // Round headers are short lines; "Round 2 invitation" inside a paragraph is not one.
    if (!KW.round.test(l) || KW.finale.test(l) || l.length > 80) return;
    const num = /round\s*(\d+)/i.exec(l)?.[1];
    const prev = rounds.at(-1);
    // A detail line ("Offline audition at …", "also on Google Meet") right after a numbered round belongs to it.
    if (!num && prev && i - lastRoundLine <= 3 && parseDates(l, referenceDate).length === 0) {
      const lineMode = detectMode(l);
      if (lineMode && prev.mode && lineMode !== prev.mode) prev.mode = 'hybrid';
      else prev.mode ??= lineMode;
      if (!prev.venue && KW.venue.test(l) && !/google\s*meet|zoom/i.test(l)) {
        prev.venue = l.replace(/^(offline\s+audition\s*(at|:)?|venue\s*:)\s*/i, '').trim().slice(0, 200);
      }
      prev.city ??= detectCities(l)[0]?.name ?? null;
      prev.online_platform ??= /google\s*meet/i.test(l) ? 'Google Meet' : /zoom/i.test(l) ? 'Zoom' : null;
      lastRoundLine = i;
      return;
    }
    lastRoundLine = i;
    const following: string[] = [];
    for (let j = i + 1; j < Math.min(ls.length, i + 5) && !isHeader(ls[j]!); j++) following.push(ls[j]!);
    const block = [l, ...following].join('\n');
    const own = parseDates(l, referenceDate);
    const blockDates = own.length ? own : following.flatMap((f) => parseDates(f, referenceDate));
    const dateLine = following.find((f) => parseDates(f, referenceDate).length) ?? '';
    const dateIsDeadline = !own.length && blockDates.length > 0 && KW.deadline.test(dateLine);
    const mode = detectMode(block);
    const venueLine = [l, ...following].find((x) => KW.venue.test(x) && !/google\s*meet|zoom|audition/i.test(x));
    const round: ExtractedRound = {
      round_number: num ? Number(num) : rounds.length + 1,
      name: l.replace(/\s+/g, ' ').slice(0, 120),
      kind: /semi/i.test(l) ? 'semi_final' : 'audition',
      mode,
      start_date: dateIsDeadline ? null : (blockDates[0]?.iso ?? null),
      end_date: blockDates.at(-1)?.iso ?? null,
      venue: venueLine ? cleanOcrLine(venueLine.replace(/^(offline\s+audition\s*(at|:)?|venue\s*:)\s*/i, '')).slice(0, 200) : null,
      city: detectCities(block)[0]?.name ?? null,
      online_platform: /google\s*meet/i.test(block) ? 'Google Meet' : /zoom/i.test(block) ? 'Zoom' : null,
      submission_requirements: /video/i.test(block) ? 'Video submission' : null,
      song_duration: /(\d+\s*(?:-|to)\s*\d+|\d+)\s*(min|minutes|मिनिट)/i.exec(block)?.[0] ?? null,
      notes: dateIsDeadline ? 'Entries must be submitted by the end date' : null,
    };
    const twin = rounds.find((r) => r.round_number === round.round_number && r.start_date === round.start_date && r.end_date === round.end_date);
    if (twin) {
      if (twin.mode && round.mode && twin.mode !== round.mode) twin.mode = 'hybrid';
      twin.venue ??= round.venue;
      twin.online_platform ??= round.online_platform;
      twin.city ??= round.city;
      twin.name = `Round ${twin.round_number} – ${twin.mode === 'hybrid' ? 'in person or online' : (twin.name ?? '')}`.slice(0, 120);
      return;
    }
    rounds.push(round);
  });
  ex.rounds = consolidateRounds(rounds);
  if (!ex.registration.deadline) {
    // "Round 1: online audition – send video before <date>" is the effective submission deadline
    const r1 = rounds.find((r) => r.round_number === 1 && r.mode === 'online');
    if (r1?.end_date && KW.deadline.test(src)) ex.registration.deadline = r1.end_date;
  }

  // Finale venue: within the 3 lines under the finale header
  const finaleIdx = ls.findIndex((l) => KW.finale.test(l));
  if (finaleIdx >= 0) {
    const near = ls.slice(finaleIdx, finaleIdx + 4);
    const venueLine =
      near.find((x) => KW.venue.test(x) && !KW.finale.test(x)) ??
      near.slice(1).find((x) => detectCities(x).length && !KW.round.test(x) && parseDates(x, referenceDate).length === 0);
    if (venueLine) ex.final_event.venue = cleanOcrLine(venueLine.replace(/^(venue\s*:)\s*/i, '')).slice(0, 200);
    ex.final_event.city = detectCities(near.join(' '))[0]?.name ?? null;
  }

  // Money
  const amounts = parseAmounts(src);
  // Amounts often sit on the line below their label ("Total Cash Prizes Worth\nINR 3,00,000/-").
  const before = (i: number, n: number) => src.slice(Math.max(0, i - n), i);
  const prizeAmounts = amounts.filter((a) => KW.prize.test(contextBefore(src, a.index, 60)) || KW.prize.test(lineAt(src, a.index)) || KW.prize.test(before(a.index, 70)));
  const feeAmounts = amounts.filter((a) => !prizeAmounts.includes(a) && (KW.fee.test(contextBefore(src, a.index, 40)) || KW.fee.test(lineAt(src, a.index))));
  const total = prizeAmounts.find((a) => /total|worth|एकूण|कुल/i.test(`${before(a.index, 70)}${lineAt(src, a.index)}`));
  ex.prizes.total_prize_inr = total?.amount ?? (prizeAmounts.length ? Math.max(...prizeAmounts.map((a) => a.amount)) : null);
  const prizeLine = (total ?? prizeAmounts[0]) ? lineAt(src, (total ?? prizeAmounts[0])!.index).trim() : null;
  ex.prizes.prize_text = prizeLine;
  if (KW.free.test(src)) {
    ex.registration.fee_inr = 0;
    // Keep the whole sentence: "Registration is FREE for a limited time (regular fee ₹500)".
    const m = KW.free.exec(src)!;
    const sentenceStart = Math.max(src.lastIndexOf('\n', m.index), src.lastIndexOf('. ', m.index)) + 1;
    const sentenceEnd = src.slice(m.index).search(/\.\s|\n|$/);
    ex.registration.fee_text = src.slice(sentenceStart, m.index + sentenceEnd).trim().slice(0, 200) || m[0];
  } else if (feeAmounts.length) {
    ex.registration.fee_inr = Math.min(...feeAmounts.map((a) => a.amount));
    ex.registration.fee_text = lineAt(src, feeAmounts[0]!.index).trim();
  }
  ex.prizes.certificates = KW.certificate.test(src) ? true : null;

  // Location / mode
  const cities = detectCities(src);
  const primaryCity = ex.final_event.city ? findCity(ex.final_event.city) : cities[0] ?? null;
  ex.location.city = primaryCity?.name ?? null;
  ex.location.state = primaryCity?.state ?? null;
  ex.location.mode = detectMode(src);
  ex.location.venue = ex.final_event.venue ?? rounds.find((r) => r.venue)?.venue ?? null;

  // Eligibility
  const range = AGE_RANGE.exec(src);
  if (range) {
    const a = Number(range[1] ?? range[3]);
    const b = Number(range[2] ?? range[4]);
    if (a < b && b <= 100) {
      ex.eligibility.min_age = a;
      ex.eligibility.max_age = b;
    }
  } else {
    const min = AGE_MIN.exec(src);
    const max = AGE_MAX.exec(src);
    if (min) ex.eligibility.min_age = Number(min[1] ?? min[2] ?? min[3]);
    if (max) ex.eligibility.max_age = Number(max[1]);
  }
  if (/(only\s+(for\s+)?(girls|women|female)|female\s+(singers?|only)|महिला\s*(साठी|के\s+लिए))/iu.test(src)) ex.eligibility.gender_restriction = 'female';
  else if (/(only\s+(for\s+)?(boys|men|male)|male\s+(singers?\s+)?only)/i.test(src)) ex.eligibility.gender_restriction = 'male';
  if (/(students?\s+only|only\s+(for\s+)?students|intercollege|inter[-\s]college|college\s+students)/i.test(src)) ex.eligibility.student_status = 'students_only';
  ex.eligibility.participation_types = PARTICIPATION_PATTERNS.filter(([, re]) => re.test(src)).map(([p]) => p);

  // Styles & type
  ex.styles = uniq(STYLE_PATTERNS.filter(([, re]) => re.test(src)).map(([s]) => s));
  if (/talent\s*hunt/i.test(src)) ex.competition_type = 'talent_hunt';
  else if (/audition/i.test(src) && !/competition|contest|स्पर्धा/iu.test(src)) ex.competition_type = 'audition';
  else if (OPPORTUNITY_TERMS.test(src)) ex.competition_type = 'competition';

  // Organizer / title
  const orgLine = ls.map((l) => KW.organizer.exec(l)).find(Boolean);
  // "…Competition 2027 by Nagarik Social Foundation." — named bodies with a typical suffix.
  const byOrg = /\bby\s+((?:[A-Z][\w&.'-]*\s+){0,5}(?:Foundation|Academy|Trust|Society|Institute|Club|Sangh|Mandal|Sanstha|Sabha|Kendra|Association|Studio|School|College|University))\b/u.exec(src);
  ex.organizer = orgLine?.[2]?.trim().replace(/[.,;]+$/, '').slice(0, 150) || byOrg?.[1]?.trim() || null;
  ex.title = guessTitle(ls);

  ex.detected_languages = uniq([
    ...(/[a-z]{3,}/i.test(src) ? ['English'] : []),
    ...(/[\u0900-\u097F]/.test(src) ? [/ळ|आहे|आणि|साठी|पर्यंत|नोंदणी|च्या\s|ची\s|चे\s/u.test(src) ? 'Marathi' : 'Hindi'] : []),
  ]);

  // Confidence: heuristics are never high-confidence.
  const signals = [ex.title, ex.registration.deadline ?? ex.rounds[0]?.start_date, phones[0] ?? emails[0], ex.location.city].filter(Boolean).length;
  ex.overall_confidence = ex.is_singing_opportunity ? Math.min(0.55, 0.2 + signals * 0.09) : 0.1;

  const allUrls = uniq([...urls, ...knownUrls]);
  return {
    extraction: ex,
    relevance,
    dates,
    facts: {
      phones: new Set(phones),
      emails: new Set(emails),
      urls: allUrls,
      dates: new Set(dates.map((d) => d.iso)),
      amounts: amounts.map((a) => a.amount),
    },
  };
}
