import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { SINGING_STYLE_LABELS, type AppSettings } from '@surtaal/shared';
import type { Db } from '../../db/client';
import { competitionCategories, competitions, searchKeywords } from '../../db/schema';
import { titleTokens } from '../../lib/normalize';
import { GEO_SCOPE_TERMS } from '../settings';

/** Seed queries (English + Indian languages). Admins can edit these in the dashboard. */
export const SEED_QUERIES: { query: string; language: string; region?: string }[] = [
  { query: 'singing competition India 2027', language: 'en', region: 'all_india' },
  { query: 'vocal competition Maharashtra', language: 'en', region: 'maharashtra' },
  { query: 'open singing auditions Pune', language: 'en', region: 'pune' },
  { query: 'singing auditions Mumbai', language: 'en', region: 'mumbai' },
  { query: 'Bollywood singing competition registration', language: 'en' },
  { query: 'Indian classical singing competition', language: 'en' },
  { query: 'online singing competition India', language: 'en', region: 'online' },
  { query: 'playback singing auditions', language: 'en' },
  { query: 'Marathi singing competition', language: 'en', region: 'maharashtra' },
  { query: 'Hindi singing competition', language: 'en' },
  { query: 'classical vocal auditions', language: 'en' },
  { query: 'music talent hunt India', language: 'en' },
  { query: 'singing competition registration open', language: 'en' },
  { query: 'singing competition cash prize', language: 'en' },
  { query: 'female singer auditions India', language: 'en' },
  { query: 'solo singing competition', language: 'en' },
  { query: 'duet singing competition', language: 'en' },
  { query: 'intercollege singing competition', language: 'en' },
  { query: 'cultural festival singing auditions', language: 'en' },
  { query: 'ghazal singing competition', language: 'en' },
  { query: 'bhajan singing competition', language: 'en' },
  { query: 'गायन स्पर्धा पुणे', language: 'mr', region: 'pune' },
  { query: 'गायन स्पर्धा 2027', language: 'mr', region: 'maharashtra' },
  { query: 'मराठी गायन स्पर्धा नोंदणी', language: 'mr', region: 'maharashtra' },
  { query: 'गायन प्रतियोगिता ऑडिशन', language: 'hi' },
  { query: 'संगीत प्रतियोगिता पंजीकरण', language: 'hi' },
  { query: 'பாடல் போட்டி', language: 'ta' },
  { query: 'పాటల పోటీ', language: 'te' },
  { query: 'ಹಾಡುಗಾರಿಕೆ ಸ್ಪರ್ಧೆ', language: 'kn' },
  { query: 'গানের প্রতিযোগিতা', language: 'bn' },
];

/** Pick the least-recently-run enabled queries for this run. */
export async function pickQueries(db: Db, limit: number) {
  return db
    .select({ id: searchKeywords.id, query: searchKeywords.query, language: searchKeywords.language, region: searchKeywords.region })
    .from(searchKeywords)
    .where(eq(searchKeywords.enabled, true))
    .orderBy(sql`${searchKeywords.lastRunAt} asc nulls first`, desc(searchKeywords.totalRelevant), asc(searchKeywords.createdAt))
    .limit(limit);
}

/**
 * Generate new queries from recently discovered competitions (organiser names,
 * styles × cities in scope). Bounded so the keyword table doesn't grow forever.
 */
export async function generateDynamicQueries(db: Db, settings: AppSettings, maxGenerated = 150): Promise<number> {
  const [{ count }] = (await db.select({ count: sql<number>`count(*)::int` }).from(searchKeywords).where(eq(searchKeywords.generated, true))) as [{ count: number }];
  if (count >= maxGenerated) return 0;
  const since = new Date(Date.now() - 45 * 86_400_000);
  const recent = await db
    .select({ title: competitions.title, city: competitions.city, styles: sql<string[]>`coalesce((select array_agg(${competitionCategories.categorySlug}) from ${competitionCategories} where ${competitionCategories.competitionId} = ${competitions.id}), '{}')` })
    .from(competitions)
    .where(and(gte(competitions.firstDiscoveredAt, since), sql`${competitions.status} in ('discovered','verified')`))
    .limit(50);
  const geo = settings.geoScopes.flatMap((g) => GEO_SCOPE_TERMS[g]);
  const candidates = new Set<string>();
  for (const r of recent) {
    const toks = titleTokens(r.title).slice(0, 4);
    if (toks.length >= 2) candidates.add(`${toks.join(' ')} singing competition`);
    for (const s of r.styles.slice(0, 2)) {
      const label = SINGING_STYLE_LABELS[s as keyof typeof SINGING_STYLE_LABELS];
      if (label && s !== 'other') candidates.add(`${label.split(' /')[0]} singing competition ${r.city ?? geo[0] ?? 'India'}`);
    }
  }
  let added = 0;
  for (const q of [...candidates].slice(0, maxGenerated - count)) {
    const res = await db.insert(searchKeywords).values({ query: q, language: 'en', generated: true }).onConflictDoNothing().returning({ id: searchKeywords.id });
    added += res.length;
  }
  return added;
}
