import { hammingDistance } from '../lib/images';
import { cosineSimilarity, jaccard, normalizeOrganizer, normalizeUrl, titleTokens, trigramSimilarity } from '../lib/normalize';

/**
 * Duplicate detection between a newly extracted announcement and existing
 * competitions. Signals are combined additively; contradictions subtract.
 * Phone numbers alone never merge — organisers reuse numbers across events and
 * editions — so a merge needs agreement on identity (title/link/poster) AND on
 * time (dates) or a near-identical poster/link.
 */

export interface DedupeRecord {
  title: string | null;
  organizerName: string | null;
  city: string | null;
  finaleDate: string | null;
  deadline: string | null;
  roundDates: string[];
  registrationUrl: string | null;
  sourceUrls: string[];
  phones: string[];
  emails: string[];
  posterHash: string | null;
  embedding: number[] | null;
}

export interface DuplicateScore {
  score: number;
  reasons: string[];
  conflicts: string[];
  /** Same identity (name + contact, same link, or same poster) regardless of conflicts. */
  strongIdentity: boolean;
}

/**
 * Share of the shorter name's distinctive words found in the longer one (prefix
 * matches count: "gen" ~ "genz"). Only for names with ≥3 distinctive words, so a
 * generic "Pune singing contest" never matches by containment alone.
 */
export function containment(a: string[], b: string[]): number {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 3) return 0;
  const hit = short.filter((t) => long.some((u) => u === t || (Math.min(t.length, u.length) >= 3 && (u.startsWith(t) || t.startsWith(u))))).length;
  return (hit / short.length) * 0.9;
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function scoreDuplicate(a: DedupeRecord, b: DedupeRecord): DuplicateScore {
  let score = 0;
  const reasons: string[] = [];
  const conflicts: string[] = [];

  // Identity signals
  const urlsA = new Set([a.registrationUrl, ...a.sourceUrls].filter(Boolean).map((u) => normalizeUrl(u!)).filter(Boolean));
  const urlsB = new Set([b.registrationUrl, ...b.sourceUrls].filter(Boolean).map((u) => normalizeUrl(u!)).filter(Boolean));
  const sharedUrl = [...urlsA].some((u) => urlsB.has(u));
  if (sharedUrl) {
    score += 0.45;
    reasons.push('Same registration/source link');
  }

  let titleSim = 0;
  if (a.title && b.title) {
    const ta = titleTokens(a.title);
    const tb = titleTokens(b.title);
    titleSim = Math.max(trigramSimilarity(ta.join(' '), tb.join(' ')), jaccard(ta, tb), containment(ta, tb));
    if (titleSim >= 0.85) {
      score += 0.35;
      reasons.push(`Very similar name (${Math.round(titleSim * 100)}%)`);
    } else if (titleSim >= 0.6) {
      score += 0.2;
      reasons.push(`Similar name (${Math.round(titleSim * 100)}%)`);
    }
  }

  if (a.posterHash && b.posterHash) {
    const d = hammingDistance(a.posterHash, b.posterHash);
    if (d <= 6) {
      score += 0.5;
      reasons.push('Near-identical poster image');
    } else if (d <= 10) {
      score += 0.2;
      reasons.push('Visually similar poster');
    }
  }

  if (a.embedding && b.embedding) {
    const sim = cosineSimilarity(a.embedding, b.embedding);
    if (sim >= 0.93) {
      score += 0.25;
      reasons.push(`Semantically equivalent description (${sim.toFixed(2)})`);
    } else if (sim >= 0.86) {
      score += 0.1;
      reasons.push(`Semantically similar description (${sim.toFixed(2)})`);
    }
  }

  // Contact signals (supporting only)
  const sharedPhone = a.phones.some((p) => b.phones.includes(p));
  const sharedEmail = a.emails.some((e) => b.emails.includes(e));
  if (sharedPhone) {
    score += 0.2;
    reasons.push('Shared contact number');
  }
  if (sharedEmail) {
    score += 0.15;
    reasons.push('Shared contact email');
  }
  if (a.organizerName && b.organizerName && trigramSimilarity(normalizeOrganizer(a.organizerName), normalizeOrganizer(b.organizerName)) >= 0.75) {
    score += 0.1;
    reasons.push('Same organiser');
  }

  // Time signals
  if (a.finaleDate && b.finaleDate) {
    if (a.finaleDate === b.finaleDate) {
      score += 0.2;
      reasons.push('Same finale date');
    } else if (dayDiff(a.finaleDate, b.finaleDate) > 2) {
      score -= 0.4;
      conflicts.push(`Different finale dates (${a.finaleDate} vs ${b.finaleDate})`);
    }
  }
  if (a.deadline && b.deadline) {
    if (a.deadline === b.deadline) {
      score += 0.15;
      reasons.push('Same registration deadline');
    } else if (dayDiff(a.deadline, b.deadline) > 45) {
      score -= 0.3;
      conflicts.push(`Deadlines far apart (${a.deadline} vs ${b.deadline})`);
    }
  }
  if (a.roundDates.length && b.roundDates.length && a.roundDates.some((d) => b.roundDates.includes(d))) {
    score += 0.1;
    reasons.push('Overlapping audition dates');
  }

  if (a.city && b.city) {
    if (a.city.toLowerCase() === b.city.toLowerCase()) score += 0.05;
    else {
      score -= 0.15;
      conflicts.push(`Different cities (${a.city} vs ${b.city})`);
    }
  }

  // Shared contacts with clearly different names are probably a different event by the same organiser.
  // (Unless the exact same deadline and finale date also match — e.g. an OCR'd poster whose stylised title was unreadable.)
  const sameSchedule = !!a.deadline && !!a.finaleDate && a.deadline === b.deadline && a.finaleDate === b.finaleDate;
  if (!sharedUrl && !(sameSchedule && (sharedPhone || sharedEmail)) && a.title && b.title && titleSim < 0.3) score = Math.min(score, 0.45);

  const posterNear = !!a.posterHash && !!b.posterHash && hammingDistance(a.posterHash, b.posterHash) <= 6;
  const strongIdentity = sharedUrl || posterNear || (titleSim >= 0.85 && (sharedPhone || sharedEmail));
  return { score: Math.max(0, Math.min(1, Math.round(score * 100) / 100)), reasons, conflicts, strongIdentity };
}

export type DedupeDecision =
  | { action: 'merge'; competitionId: string; score: DuplicateScore }
  | { action: 'review'; competitionId: string; score: DuplicateScore }
  | { action: 'new' };

export function decideDuplicate(
  subject: DedupeRecord,
  candidates: (DedupeRecord & { id: string })[],
  thresholds: { autoMerge: number; review: number },
): DedupeDecision {
  let best: { id: string; s: DuplicateScore } | null = null;
  for (const c of candidates) {
    const s = scoreDuplicate(subject, c);
    if (!best || s.score > best.s.score) best = { id: c.id, s };
  }
  if (!best) return { action: 'new' };
  if (best.s.score >= thresholds.autoMerge && best.s.conflicts.length === 0) return { action: 'merge', competitionId: best.id, score: best.s };
  // Same identity but conflicting facts: a postponement, a new edition, or a different round → a human decides.
  if (best.s.score >= thresholds.review || (best.s.strongIdentity && best.s.conflicts.length > 0)) return { action: 'review', competitionId: best.id, score: best.s };
  return { action: 'new' };
}
