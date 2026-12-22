import { eq } from 'drizzle-orm';
import { settingsSchema, type AppSettings, type DiscoveryFrequency } from '@surtaal/shared';
import type { Db } from '../db/client';
import { appSettings } from '../db/schema';

export const DEFAULT_SETTINGS: AppSettings = {
  brandName: 'SurTaal',
  brandTagline: "Singer's Opportunity Hub",
  discoveryFrequency: 'every_6_hours',
  geoScopes: ['pune', 'maharashtra', 'all_india', 'online'],
  maxQueriesPerRun: 12,
  autoMergeThreshold: 0.8,
  reviewThreshold: 0.5,
};

const KEY = 'app';

export async function getSettings(db: Db, brandOverride?: string): Promise<AppSettings> {
  const row = await db.query.appSettings.findFirst({ where: eq(appSettings.key, KEY) });
  const merged = { ...DEFAULT_SETTINGS, ...(brandOverride ? { brandName: brandOverride } : {}), ...((row?.value as Partial<AppSettings>) ?? {}) };
  const parsed = settingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : DEFAULT_SETTINGS;
}

export async function updateSettings(db: Db, patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await getSettings(db);
  const next = settingsSchema.parse({ ...current, ...patch });
  await db
    .insert(appSettings)
    .values({ key: KEY, value: next })
    .onConflictDoUpdate({ target: appSettings.key, set: { value: next, updatedAt: new Date() } });
  return next;
}

/** Cron expressions (Asia/Kolkata) for each discovery frequency. Minutes are offset to avoid :00 load spikes. */
export function discoveryCron(f: DiscoveryFrequency): string | null {
  switch (f) {
    case 'every_3_hours':
      return '17 */3 * * *';
    case 'every_6_hours':
      return '17 */6 * * *';
    case 'every_12_hours':
      return '17 6,18 * * *';
    case 'daily':
      return '17 6 * * *';
    case 'weekly':
      return '17 6 * * 1';
    case 'off':
      return null;
  }
}

/** Geographic scope → extra search terms used by query generation. */
export const GEO_SCOPE_TERMS: Record<AppSettings['geoScopes'][number], string[]> = {
  pune: ['Pune'],
  mumbai: ['Mumbai'],
  maharashtra: ['Maharashtra', 'Nashik', 'Nagpur'],
  all_india: ['India'],
  online: ['online India'],
  international_online: ['online international'],
};
