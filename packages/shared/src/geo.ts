/** Indian states & union territories (used for preferences and location normalisation). */
export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Andaman and Nicobar Islands', 'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
] as const;

/**
 * Major cities with their state, plus common alternate spellings / scripts.
 * Used by the heuristic extractor and for normalising AI output.
 */
export const INDIAN_CITIES: { name: string; state: string; aliases: string[] }[] = [
  { name: 'Pune', state: 'Maharashtra', aliases: ['poona', 'पुणे'] },
  { name: 'Mumbai', state: 'Maharashtra', aliases: ['bombay', 'मुंबई', 'navi mumbai', 'thane', 'ठाणे'] },
  { name: 'Nagpur', state: 'Maharashtra', aliases: ['नागपूर', 'नागपुर'] },
  { name: 'Nashik', state: 'Maharashtra', aliases: ['nasik', 'नाशिक'] },
  { name: 'Aurangabad', state: 'Maharashtra', aliases: ['chhatrapati sambhajinagar', 'छत्रपती संभाजीनगर', 'औरंगाबाद'] },
  { name: 'Kolhapur', state: 'Maharashtra', aliases: ['कोल्हापूर'] },
  { name: 'Solapur', state: 'Maharashtra', aliases: ['सोलापूर'] },
  { name: 'Satara', state: 'Maharashtra', aliases: ['सातारा'] },
  { name: 'Sangli', state: 'Maharashtra', aliases: ['सांगली'] },
  { name: 'Ahmednagar', state: 'Maharashtra', aliases: ['ahilyanagar', 'अहमदनगर'] },
  { name: 'Delhi', state: 'Delhi', aliases: ['new delhi', 'दिल्ली', 'नई दिल्ली'] },
  { name: 'Bengaluru', state: 'Karnataka', aliases: ['bangalore', 'ಬೆಂಗಳೂರು'] },
  { name: 'Mysuru', state: 'Karnataka', aliases: ['mysore'] },
  { name: 'Chennai', state: 'Tamil Nadu', aliases: ['madras', 'சென்னை'] },
  { name: 'Coimbatore', state: 'Tamil Nadu', aliases: [] },
  { name: 'Hyderabad', state: 'Telangana', aliases: ['హైదరాబాద్'] },
  { name: 'Kolkata', state: 'West Bengal', aliases: ['calcutta', 'কলকাতা'] },
  { name: 'Ahmedabad', state: 'Gujarat', aliases: ['अहमदाबाद'] },
  { name: 'Surat', state: 'Gujarat', aliases: [] },
  { name: 'Vadodara', state: 'Gujarat', aliases: ['baroda'] },
  { name: 'Jaipur', state: 'Rajasthan', aliases: ['जयपुर'] },
  { name: 'Lucknow', state: 'Uttar Pradesh', aliases: ['लखनऊ'] },
  { name: 'Varanasi', state: 'Uttar Pradesh', aliases: ['banaras', 'वाराणसी'] },
  { name: 'Kanpur', state: 'Uttar Pradesh', aliases: [] },
  { name: 'Noida', state: 'Uttar Pradesh', aliases: [] },
  { name: 'Gurugram', state: 'Haryana', aliases: ['gurgaon'] },
  { name: 'Chandigarh', state: 'Chandigarh', aliases: [] },
  { name: 'Indore', state: 'Madhya Pradesh', aliases: ['इंदौर'] },
  { name: 'Bhopal', state: 'Madhya Pradesh', aliases: ['भोपाल'] },
  { name: 'Patna', state: 'Bihar', aliases: ['पटना'] },
  { name: 'Bhubaneswar', state: 'Odisha', aliases: [] },
  { name: 'Guwahati', state: 'Assam', aliases: [] },
  { name: 'Kochi', state: 'Kerala', aliases: ['cochin'] },
  { name: 'Thiruvananthapuram', state: 'Kerala', aliases: ['trivandrum'] },
  { name: 'Visakhapatnam', state: 'Andhra Pradesh', aliases: ['vizag'] },
  { name: 'Vijayawada', state: 'Andhra Pradesh', aliases: [] },
  { name: 'Goa', state: 'Goa', aliases: ['panaji', 'panjim'] },
  { name: 'Dehradun', state: 'Uttarakhand', aliases: [] },
  { name: 'Ranchi', state: 'Jharkhand', aliases: [] },
  { name: 'Raipur', state: 'Chhattisgarh', aliases: [] },
  { name: 'Amritsar', state: 'Punjab', aliases: [] },
  { name: 'Ludhiana', state: 'Punjab', aliases: [] },
];

export function findCity(input: string | null | undefined): { name: string; state: string } | null {
  if (!input) return null;
  const needle = input.trim().toLowerCase();
  for (const c of INDIAN_CITIES) {
    if (c.name.toLowerCase() === needle || c.aliases.includes(needle)) return { name: c.name, state: c.state };
  }
  return null;
}

export function normaliseState(input: string | null | undefined): string | null {
  if (!input) return null;
  const needle = input.trim().toLowerCase();
  const hit = INDIAN_STATES.find((s) => s.toLowerCase() === needle);
  if (hit) return hit;
  const aliases: Record<string, string> = { mh: 'Maharashtra', 'महाराष्ट्र': 'Maharashtra', ka: 'Karnataka', tn: 'Tamil Nadu', up: 'Uttar Pradesh', mp: 'Madhya Pradesh', wb: 'West Bengal', 'new delhi': 'Delhi' };
  return aliases[needle] ?? input.trim();
}
