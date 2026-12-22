import {
  SINGING_STYLE_LABELS,
  daysUntil,
  formatInrCompact,
  type EventMode,
  type MatchReason,
  type MatchResult,
  type ParticipationType,
  type SingingStyle,
} from '@surtaal/shared';

/**
 * Relevance scoring between a singer and a competition (0–100) with a
 * human-readable explanation. Missing profile or competition information is
 * scored neutrally — an opportunity is never rejected because optional data is
 * absent. Only *explicit* conflicts (stated age limit, stated gender restriction,
 * closed registration) produce an "ineligible"/closed verdict.
 */

export interface MatchProfile {
  birthDate: string | null;
  city: string | null;
  state: string | null;
  gender: 'female' | 'male' | 'other' | null;
  isStudent: boolean | null;
}

export interface MatchPreferences {
  preferredCities: string[];
  preferredStates: string[];
  allIndia: boolean;
  onlineOnly: boolean;
  includeInternationalOnline: boolean;
  willingToTravel: boolean;
  styles: SingingStyle[];
  allStyles: boolean;
  participationTypes: ParticipationType[];
  feePreference: 'any' | 'free_only';
  minPrizeInr: number | null;
  auditionMode: 'any' | 'online' | 'offline';
}

export interface MatchCompetition {
  mode: EventMode | null;
  city: string | null;
  state: string | null;
  styles: SingingStyle[];
  minAge: number | null;
  maxAge: number | null;
  genderRestriction: 'female' | 'male' | 'other' | null;
  studentStatus: 'students_only' | 'professionals_only' | 'amateurs_only' | null;
  participationTypes: ParticipationType[];
  deadline: string | null;
  finaleDate: string | null;
  feeInr: number | null;
  totalPrizeInr: number | null;
}

export const DEFAULT_PREFERENCES: MatchPreferences = {
  preferredCities: [],
  preferredStates: [],
  allIndia: true,
  onlineOnly: false,
  includeInternationalOnline: true,
  willingToTravel: false,
  styles: [],
  allStyles: true,
  participationTypes: [],
  feePreference: 'any',
  minPrizeInr: null,
  auditionMode: 'any',
};

export function ageOn(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age--;
  return age;
}

const eq = (a: string | null, b: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

export function computeMatch(profile: MatchProfile, prefs: MatchPreferences, c: MatchCompetition, today: string): MatchResult {
  const reasons: MatchReason[] = [];
  const pos = (text: string) => reasons.push({ kind: 'positive', text });
  const neu = (text: string) => reasons.push({ kind: 'neutral', text });
  const neg = (text: string) => reasons.push({ kind: 'negative', text });
  let eligibility: MatchResult['eligibility'] = 'eligible';
  let unknownEligibility = false;

  // Geography — 30
  let geo = 0;
  const cities = prefs.preferredCities.length ? prefs.preferredCities : profile.city ? [profile.city] : [];
  const states = prefs.preferredStates.length ? prefs.preferredStates : profile.state ? [profile.state] : [];
  if (c.mode === 'online') {
    geo = prefs.auditionMode === 'offline' ? 15 : 30;
    pos('Online — participate from anywhere');
  } else if (prefs.onlineOnly && c.mode === 'offline') {
    geo = 0;
    neg('Offline event, but you prefer online-only opportunities');
  } else if (cities.some((x) => eq(x, c.city))) {
    geo = 30;
    pos(`In ${c.city}, one of your preferred cities`);
  } else if (c.mode === 'hybrid' && !c.city) {
    geo = 24;
    pos('Hybrid format with an online option');
  } else if (states.some((x) => eq(x, c.state))) {
    geo = 22;
    pos(`In ${c.state}, your preferred state`);
  } else if (c.mode === 'hybrid') {
    geo = 20;
    pos(`Has an online option (offline rounds in ${c.city})`);
  } else if (!c.city && !c.state) {
    geo = 14;
    neu('Location not stated on the announcement');
  } else if (prefs.allIndia || prefs.willingToTravel) {
    geo = 15;
    neu(`In ${c.city ?? c.state} — outside your preferred area, but you're open to travel`);
  } else if (!cities.length && !states.length) {
    geo = 15;
    neu(`In ${c.city ?? c.state} — add preferred cities to sharpen matches`);
  } else {
    geo = 4;
    neg(`In ${c.city ?? c.state}, outside your preferred area`);
  }

  // Style — 25
  let style = 0;
  const wanted = prefs.allStyles ? [] : prefs.styles;
  if (c.styles.length === 0) {
    style = 18;
    neu('Open to all singing styles (no genre restriction stated)');
  } else if (wanted.length === 0) {
    style = 20;
    neu(`Style: ${c.styles.map((s) => SINGING_STYLE_LABELS[s]).join(', ')}`);
  } else {
    const hit = c.styles.filter((s) => wanted.includes(s) || (s === 'indian_classical' && wanted.some((w) => w === 'hindustani_classical' || w === 'carnatic_classical')) || ((s === 'hindustani_classical' || s === 'carnatic_classical') && wanted.includes('indian_classical')));
    if (hit.length) {
      style = 25;
      pos(`Matches your style: ${hit.map((s) => SINGING_STYLE_LABELS[s]).join(', ')}`);
    } else {
      style = 5;
      neg(`Style (${c.styles.map((s) => SINGING_STYLE_LABELS[s]).join(', ')}) isn't one you selected`);
    }
  }

  // Eligibility — 25
  let elig = 25;
  if (c.minAge !== null || c.maxAge !== null) {
    if (profile.birthDate) {
      const age = ageOn(profile.birthDate, c.deadline && c.deadline > today ? c.deadline : today);
      const tooYoung = c.minAge !== null && age < c.minAge;
      const tooOld = c.maxAge !== null && age > c.maxAge;
      if (tooYoung || tooOld) {
        elig = 0;
        eligibility = 'ineligible';
        neg(`Age limit ${c.minAge ?? 0}–${c.maxAge ?? '∞'}; you'd be ${age}`);
      } else pos(`You meet the age limit (${c.minAge ?? 'any'}–${c.maxAge ?? 'any'})`);
    } else {
      elig -= 8;
      unknownEligibility = true;
      neu(`Age limit ${c.minAge ?? 'any'}–${c.maxAge ?? 'any'} — add your date of birth to check`);
    }
  } else {
    elig -= 3;
    neu('No age limit stated — check the poster or organiser');
  }
  if (c.genderRestriction) {
    if (!profile.gender) {
      unknownEligibility = true;
      elig -= 5;
      neu(`Open to ${c.genderRestriction} singers only`);
    } else if (profile.gender !== c.genderRestriction) {
      elig = 0;
      eligibility = 'ineligible';
      neg(`Restricted to ${c.genderRestriction} singers`);
    }
  }
  if (c.studentStatus === 'students_only') {
    if (profile.isStudent === false) {
      elig = 0;
      eligibility = 'ineligible';
      neg('Open to students only');
    } else if (profile.isStudent === null) {
      unknownEligibility = true;
      neu('Open to students only');
    } else pos('Student competition — you qualify');
  }
  if (c.participationTypes.length && prefs.participationTypes.length) {
    if (c.participationTypes.some((p) => prefs.participationTypes.includes(p))) pos(`Accepts ${c.participationTypes.join('/')} entries`);
    else {
      elig = Math.max(0, elig - 10);
      neg(`Only ${c.participationTypes.join('/')} entries`);
    }
  }
  if (eligibility !== 'ineligible' && unknownEligibility) eligibility = 'unknown';

  // Registration availability — 10
  let reg = 0;
  let registrationOpen: boolean | null = null;
  if (c.deadline) {
    const left = daysUntil(c.deadline, today);
    if (left < 0) {
      registrationOpen = false;
      neg('Registration deadline has passed');
    } else {
      registrationOpen = true;
      reg = 10;
      if (left <= 3) neg(left === 0 ? 'Registration closes today' : `Registration closes in ${left} day${left === 1 ? '' : 's'}`);
      else pos(`Registration open — ${left} days left`);
    }
  } else if (c.finaleDate && daysUntil(c.finaleDate, today) < 0) {
    registrationOpen = false;
    neg('Event date has passed');
  } else {
    reg = 5;
    neu('Registration deadline not stated');
  }

  // Preferences — 10
  let pref = 10;
  if (prefs.feePreference === 'free_only') {
    if (c.feeInr === 0) pos('Free to enter');
    else if (c.feeInr && c.feeInr > 0) {
      pref -= 6;
      neg(`Entry fee ${formatInrCompact(c.feeInr)} (you prefer free competitions)`);
    } else pref -= 2;
  } else if (c.feeInr === 0) pos('Free to enter');
  if (prefs.minPrizeInr) {
    if (c.totalPrizeInr !== null && c.totalPrizeInr >= prefs.minPrizeInr) pos(`Prize pool ${formatInrCompact(c.totalPrizeInr)}`);
    else if (c.totalPrizeInr !== null) {
      pref -= 4;
      neg(`Prize pool ${formatInrCompact(c.totalPrizeInr)} is below your minimum`);
    } else pref -= 1;
  } else if (c.totalPrizeInr) pos(`Prize pool ${formatInrCompact(c.totalPrizeInr)}`);
  if (prefs.auditionMode === 'online' && c.mode === 'offline') pref -= 3;
  if (prefs.auditionMode === 'offline' && c.mode === 'online') pref -= 3;

  let score = geo + style + elig + reg + Math.max(0, pref);
  if (eligibility === 'ineligible') score = Math.min(score, 25);
  if (registrationOpen === false) score = Math.min(score, 20);
  score = Math.max(0, Math.min(100, Math.round(score)));

  const label: MatchResult['label'] = score >= 80 ? 'Excellent match' : score >= 60 ? 'Good match' : score >= 40 ? 'Possible match' : 'Low match';
  return { score, label, eligibility, registrationOpen, reasons };
}
