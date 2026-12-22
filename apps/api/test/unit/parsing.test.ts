import { describe, expect, it } from 'vitest';
import { parseDates } from '../../src/services/extraction/parse-dates';
import { parseAmounts } from '../../src/services/extraction/parse-money';
import { normalizePhone, normalizeTitle, normalizeUrl, slugify } from '../../src/lib/normalize';

const REF = '2026-12-21';
const isos = (t: string) => parseDates(t, REF).map((d) => d.iso);

describe('parseDates', () => {
  it('parses English day-month-year formats', () => {
    expect(isos('Last date 25 December 2026')).toEqual(['2026-12-25']);
    expect(isos('Finale on 17th Jan, 2027')).toEqual(['2027-01-17']);
    expect(isos('Dec 31, 2026')).toEqual(['2026-12-31']);
  });

  it('expands multi-day lists', () => {
    expect(isos('Round 2: 9 & 10 January 2027')).toEqual(['2027-01-09', '2027-01-10']);
  });

  it('reads numeric dates day-first (Indian convention)', () => {
    expect(isos('25/12/2026')).toEqual(['2026-12-25']);
    expect(isos('05-01-27')).toEqual(['2027-01-05']);
    expect(isos('31/02/2026')).toEqual([]); // invalid date rejected
  });

  it('parses Marathi/Hindi month names and Devanagari digits', () => {
    expect(isos('२५ डिसेंबर २०२६ पर्यंत')).toEqual(['2026-12-25']);
    expect(isos('10 जनवरी 2027')).toEqual(['2027-01-10']);
  });

  it('infers a missing year as the next occurrence and flags it', () => {
    const [d] = parseDates('Auditions on 3 March', REF);
    expect(d?.iso).toBe('2027-03-03');
    expect(d?.yearInferred).toBe(true);
  });
});

describe('parseAmounts', () => {
  it('parses Indian number grouping and units', () => {
    expect(parseAmounts('Total prizes ₹30,00,000').map((a) => a.amount)).toEqual([3_000_000]);
    expect(parseAmounts('Prize 1.5 Lakh').map((a) => a.amount)).toEqual([150_000]);
    expect(parseAmounts('Rs. 500/- entry').map((a) => a.amount)).toEqual([500]);
    expect(parseAmounts('₹2 crore').map((a) => a.amount)).toEqual([20_000_000]);
    expect(parseAmounts('५० हजार रुपये').map((a) => a.amount)).toEqual([50_000]);
  });

  it('does not treat phone numbers as money', () => {
    expect(parseAmounts('Call 8484040982')).toEqual([]);
  });
});

describe('normalisation', () => {
  it('normalises Indian phone numbers', () => {
    expect(normalizePhone('+91 84840 40982')).toBe('8484040982');
    expect(normalizePhone('084840-40982')).toBe('8484040982');
    expect(normalizePhone('12345')).toBeNull();
  });

  it('strips tracking parameters and www from URLs', () => {
    expect(normalizeUrl('https://www.Example.com/comp/?utm_source=ig&b=2&a=1#x')).toBe('example.com/comp?a=1&b=2');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
  });

  it('reduces titles to identity tokens', () => {
    expect(normalizeTitle('GenZ Sampurna Vande Mataram – Singing and Music Competition 2027')).toBe('genz sampurna vande mataram');
  });

  it('slugifies', () => {
    expect(slugify('Sur Sangram: Season 3!')).toBe('sur-sangram-season-3');
    expect(slugify('मराठी स्पर्धा')).toBe('competition');
  });
});
