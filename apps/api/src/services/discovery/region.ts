import { findCity, INDIAN_STATES, normaliseState, type Extraction } from '@surtaal/shared';

const INDIA = /^(the )?(republic of )?(india|bharat|भारत|in|ind)$/iu;
/** Answers that describe reach, not a country. */
const NOT_A_COUNTRY = /\b(world|worldwide|global|international|online|virtual|any|all|multiple|various|unknown|none|n\/a)\b/i;

const foreignCountry = (value: string | null): string | null => {
  const v = value?.trim();
  return v && !INDIA.test(v) && !NOT_A_COUNTRY.test(v) && !/\bindia\b/i.test(v) ? v : null;
};

/**
 * Why a contest is out of reach for a singer who travels only within India, or null if it is fine.
 * Unknown countries are kept: only a clearly foreign location or residence rule excludes a contest.
 */
export function outsideIndia(ex: Pick<Extraction, 'location' | 'eligibility' | 'final_event'>): string | null {
  const residents = foreignCountry(ex.eligibility.residence_country);
  if (residents) return `Only open to people living in ${residents}`;
  if (ex.location.mode === 'online') return null;
  const country = foreignCountry(ex.location.country);
  if (!country) return null;
  // An Indian city or state outweighs the country field.
  if (findCity(ex.location.city) || findCity(ex.final_event.city) || isIndianState(ex.location.state)) return null;
  return `Needs attendance in ${country}, outside India`;
}

function isIndianState(state: string | null): boolean {
  return (INDIAN_STATES as readonly (string | null)[]).includes(normaliseState(state));
}
