import { asciiDigits } from '../../lib/normalize';

/**
 * INR amount parser: "₹30,00,000", "Rs. 5,000/-", "INR 25000", "30 Lakh",
 * "₹1.5 crore", "५० हजार", "रु. ५००".
 */

export interface ParsedAmount {
  amount: number;
  index: number;
  raw: string;
}

const UNIT: Record<string, number> = {
  lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, l: 1e5, 'लाख': 1e5,
  crore: 1e7, crores: 1e7, cr: 1e7, 'कोटी': 1e7, 'करोड़': 1e7, 'करोड': 1e7,
  thousand: 1e3, k: 1e3, 'हजार': 1e3, 'हज़ार': 1e3,
};
const UNIT_ALT = Object.keys(UNIT).sort((a, b) => b.length - a.length).join('|');
const CUR = '(?:₹|rs\\.?|inr|rupees|रु\\.?|रुपये|रुपए)';
const NUM = '(\\d{1,3}(?:,\\d{2,3})+|\\d+(?:\\.\\d+)?)';

const RE_CURRENCY_FIRST = new RegExp(`${CUR}\\s*${NUM}(?:\\s*(${UNIT_ALT})(?![\\p{L}]))?(?:\\s*/-)?`, 'giu');
const RE_UNIT_ONLY = new RegExp(`(?<![\\d,.])${NUM}\\s*(${UNIT_ALT})(?![\\p{L}])`, 'giu');
const RE_NUMBER_THEN_CUR = new RegExp(`(?<![\\d,.])${NUM}\\s*(?:/-\\s*)?(?:rupees|रुपये|रुपए|inr)`, 'giu');

function toNumber(num: string, unit?: string): number {
  const base = Number(num.replace(/,/g, ''));
  const mult = unit ? (UNIT[unit.toLowerCase()] ?? 1) : 1;
  return Math.round(base * mult);
}

export function parseAmounts(text: string): ParsedAmount[] {
  const src = asciiDigits(text);
  const out: ParsedAmount[] = [];
  const taken: [number, number][] = [];
  const push = (m: RegExpMatchArray, amount: number) => {
    const s = m.index!;
    const e = s + m[0].length;
    if (taken.some(([a, b]) => s < b && e > a)) return;
    taken.push([s, e]);
    if (amount > 0 && Number.isFinite(amount)) out.push({ amount, index: s, raw: m[0].trim() });
  };
  for (const m of src.matchAll(RE_CURRENCY_FIRST)) push(m, toNumber(m[1]!, m[2]));
  for (const m of src.matchAll(RE_UNIT_ONLY)) push(m, toNumber(m[1]!, m[2]));
  for (const m of src.matchAll(RE_NUMBER_THEN_CUR)) push(m, toNumber(m[1]!));
  return out.sort((a, b) => a.index - b.index);
}
