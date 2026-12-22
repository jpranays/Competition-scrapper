import { describe, expect, it } from 'vitest';
import { decideDuplicate, scoreDuplicate, type DedupeRecord } from '../../src/services/dedupe';
import { computeMatch, DEFAULT_PREFERENCES, type MatchCompetition, type MatchProfile } from '../../src/services/matching';

const base: DedupeRecord = {
  title: 'GenZ Sampurna Vande Mataram – Singing and Music Competition',
  organizerName: null,
  city: 'Pune',
  finaleDate: '2027-01-17',
  deadline: '2026-12-25',
  roundDates: ['2027-01-09', '2027-01-10'],
  registrationUrl: null,
  sourceUrls: [],
  phones: ['8484040982', '9049133381'],
  emails: ['nagariksocialfoundation@gmail.com'],
  posterHash: null,
  embedding: null,
};
const T = { autoMerge: 0.8, review: 0.5 };

describe('duplicate detection', () => {
  it('merges the same competition announced on another platform', () => {
    const insta: DedupeRecord = { ...base, title: 'Sampurna Vande Mataram Singing Competition', phones: ['8484040982'], emails: [], roundDates: [] };
    const d = decideDuplicate(insta, [{ ...base, id: 'c1' }], T);
    expect(d.action).toBe('merge');
  });

  it('merges near-identical posters even with a garbled title', () => {
    const a = { ...base, posterHash: 'f0f0f0f0f0f0f0f0' };
    const b = { ...base, title: 'GENZ SAMPURNA', posterHash: 'f0f0f0f0f0f0f0f1', id: 'c1' };
    expect(decideDuplicate(a, [b], T).action).toBe('merge');
  });

  it('does not merge different events by the same organiser (shared phone only)', () => {
    const other: DedupeRecord = { ...base, title: 'Pune Ghazal Night Auditions', finaleDate: '2027-03-02', deadline: '2027-02-20', roundDates: [] };
    const s = scoreDuplicate(other, base);
    expect(s.score).toBeLessThan(0.5);
    expect(decideDuplicate(other, [{ ...base, id: 'c1' }], T).action).toBe('new');
  });

  it('flags next year’s edition for review instead of merging', () => {
    const nextYear = { ...base, finaleDate: '2028-01-16', deadline: '2027-12-24', roundDates: [] };
    const d = decideDuplicate(nextYear, [{ ...base, id: 'c1' }], T);
    expect(d.action).not.toBe('merge');
  });

  it('matches an official page name that is a subset of the poster name', () => {
    const page = { ...base, title: 'Gen Z Vande Mataram Singing & Music Competition 2027', emails: [], roundDates: [] };
    expect(decideDuplicate(page, [{ ...base, id: 'c1' }], T).action).toBe('merge');
  });

  it('matches an OCR read with an unreadable title when schedule and contact agree', () => {
    const ocr = { ...base, title: 'Al fining and Music Competition', phones: [], roundDates: ['2027-01-09', '2027-01-10'] };
    expect(decideDuplicate(ocr, [{ ...base, id: 'c1' }], T).action).not.toBe('new');
  });

  it('does not match short generic names by containment', () => {
    const generic = { ...base, title: 'Pune Singing Contest', phones: [], emails: [], finaleDate: null, deadline: null, roundDates: [] };
    expect(decideDuplicate(generic, [{ ...base, title: 'Pune Ghazal Singing Contest', id: 'c1' }], T).action).toBe('new');
  });

  it('treats a shared registration link as strong evidence', () => {
    const a = { ...base, title: 'Vande Mataram Gayan Spardha', registrationUrl: 'https://forms.gle/abc?utm_source=ig', phones: [] };
    const b = { ...base, registrationUrl: 'https://forms.gle/abc', id: 'c1' };
    expect(decideDuplicate(a, [b], T).action).toBe('merge');
  });
});

const profile: MatchProfile = { birthDate: '2001-05-10', city: 'Pune', state: 'Maharashtra', gender: 'female', isStudent: false };
const comp: MatchCompetition = {
  mode: 'hybrid',
  city: 'Pune',
  state: 'Maharashtra',
  styles: ['patriotic'],
  minAge: null,
  maxAge: null,
  genderRestriction: null,
  studentStatus: null,
  participationTypes: [],
  deadline: '2026-12-25',
  finaleDate: '2027-01-17',
  feeInr: null,
  totalPrizeInr: 3_000_000,
};
const TODAY = '2026-12-21';

describe('relevance matching', () => {
  it('scores a local, open competition highly and explains why', () => {
    const m = computeMatch(profile, { ...DEFAULT_PREFERENCES, preferredCities: ['Pune'] }, comp, TODAY);
    expect(m.score).toBeGreaterThanOrEqual(70);
    expect(m.eligibility).toBe('eligible');
    expect(m.registrationOpen).toBe(true);
    expect(m.reasons.some((r) => r.kind === 'positive' && r.text.includes('Pune'))).toBe(true);
  });

  it('never rejects because optional profile data is missing', () => {
    const empty: MatchProfile = { birthDate: null, city: null, state: null, gender: null, isStudent: null };
    const m = computeMatch(empty, DEFAULT_PREFERENCES, { ...comp, minAge: 16, maxAge: 30 }, TODAY);
    expect(m.eligibility).toBe('unknown');
    expect(m.score).toBeGreaterThanOrEqual(50);
  });

  it('marks explicit age conflicts as ineligible', () => {
    const m = computeMatch(profile, DEFAULT_PREFERENCES, { ...comp, minAge: 13, maxAge: 21 }, TODAY);
    expect(m.eligibility).toBe('ineligible');
    expect(m.score).toBeLessThanOrEqual(25);
  });

  it('caps closed registrations', () => {
    const m = computeMatch(profile, DEFAULT_PREFERENCES, comp, '2026-12-28');
    expect(m.registrationOpen).toBe(false);
    expect(m.score).toBeLessThanOrEqual(20);
  });

  it('respects style preferences, including the classical umbrella', () => {
    const prefs = { ...DEFAULT_PREFERENCES, allStyles: false, styles: ['hindustani_classical' as const] };
    expect(computeMatch(profile, prefs, { ...comp, styles: ['indian_classical'] }, TODAY).reasons.some((r) => r.text.startsWith('Matches your style'))).toBe(true);
    expect(computeMatch(profile, prefs, { ...comp, styles: ['western_pop'] }, TODAY).reasons.some((r) => r.kind === 'negative')).toBe(true);
  });

  it('penalises offline events for online-only singers', () => {
    const prefs = { ...DEFAULT_PREFERENCES, onlineOnly: true };
    const offline = computeMatch(profile, prefs, { ...comp, mode: 'offline' }, TODAY);
    const online = computeMatch(profile, prefs, { ...comp, mode: 'online' }, TODAY);
    expect(online.score).toBeGreaterThan(offline.score);
  });
});
