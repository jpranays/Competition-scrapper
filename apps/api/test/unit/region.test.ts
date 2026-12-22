import { emptyExtraction, type Extraction } from '@surtaal/shared';
import { describe, expect, it } from 'vitest';
import { outsideIndia } from '../../src/services/discovery/region';

const ex = (location: Partial<Extraction['location']>, residence: string | null = null) => {
  const e = emptyExtraction();
  Object.assign(e.location, location);
  e.eligibility.residence_country = residence;
  return e;
};

describe('contests outside India', () => {
  it('skips contests that need attendance abroad', () => {
    expect(outsideIndia(ex({ city: 'Dubai', country: 'United Arab Emirates', mode: 'offline' }))).toMatch(/United Arab Emirates/);
    expect(outsideIndia(ex({ city: 'Milwaukee', country: 'United States', mode: 'hybrid' }))).toMatch(/United States/);
    expect(outsideIndia(ex({ country: 'UAE', mode: null }))).toMatch(/UAE/);
  });
  it('skips online contests limited to residents of another country', () => {
    expect(outsideIndia(ex({ mode: 'online' }, 'United Arab Emirates'))).toMatch(/living in/);
  });
  it('keeps Indian, online and unclear contests', () => {
    expect(outsideIndia(ex({ city: 'Pune', country: 'India', mode: 'offline' }))).toBeNull();
    expect(outsideIndia(ex({ country: 'United Kingdom', mode: 'online' }))).toBeNull();
    expect(outsideIndia(ex({ mode: 'offline' }))).toBeNull();
    expect(outsideIndia(ex({ country: 'Worldwide', mode: 'hybrid' }))).toBeNull();
    expect(outsideIndia(ex({ mode: 'online' }, 'India'))).toBeNull();
    expect(outsideIndia(ex({ city: 'Pune', country: 'Germany', mode: 'offline' }))).toBeNull();
  });
});
