import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import { SINGING_STYLE_LABELS, SINGING_STYLES, todayInIndia } from '@surtaal/shared';
import { loadEnv } from '../config/env';
import { createDb, type Db } from './client';
import { runMigrations } from './migrate';
import {
  adminReviews,
  categories,
  competitionSources,
  competitions,
  discoverySources,
  notificationPreferences,
  searchKeywords,
  sourceAnnouncements,
  userPreferences,
  userProfiles,
  users,
} from './schema';
import { REFERENCE_COMPETITION, REFERENCE_POSTER_TEXT, SEED_SOURCES } from './seed-data';
import { SEED_QUERIES } from '../services/discovery/queries';
import { createCompetition } from '../services/competitions/write';
import { recomputeMatches } from '../services/match-store';
import { hashPassword } from '../services/auth/password';
import { DEFAULT_SETTINGS, updateSettings } from '../services/settings';

export async function seed(db: Db, opts: { adminEmail?: string; adminPassword?: string; demo?: boolean; brandName?: string } = {}) {
  await db.insert(categories).values(SINGING_STYLES.map((s) => ({ slug: s, name: SINGING_STYLE_LABELS[s] }))).onConflictDoNothing();
  for (const s of SEED_SOURCES) await db.insert(discoverySources).values(s).onConflictDoNothing({ target: discoverySources.key });
  for (const q of SEED_QUERIES) await db.insert(searchKeywords).values(q).onConflictDoNothing();
  await updateSettings(db, { ...DEFAULT_SETTINGS, ...(opts.brandName ? { brandName: opts.brandName } : {}) });

  // Reference competition (idempotent by title)
  const existing = await db.query.competitions.findFirst({ where: eq(competitions.title, REFERENCE_COMPETITION.title) });
  if (!existing) {
    await db.transaction(async (tx) => {
      const id = await createCompetition(tx, REFERENCE_COMPETITION, {
        status: 'discovered',
        verificationStatus: 'needs_verification',
        confidence: 0.9,
        originalText: REFERENCE_POSTER_TEXT,
        provenance: {
          title: 'stated',
          registrationDeadline: 'stated',
          finaleDate: 'stated',
          totalPrizeInr: 'stated',
          contactPhones: 'stated',
          contactEmails: 'stated',
          venue: 'stated',
          rounds: 'stated',
          city: 'stated',
          organizer: 'stated',
        },
      });
      const [ann] = await tx
        .insert(sourceAnnouncements)
        .values({
          platform: 'manual',
          title: 'Original poster (transcribed)',
          rawText: REFERENCE_POSTER_TEXT,
          contentHash: crypto.createHash('sha256').update(`seed:${REFERENCE_POSTER_TEXT}`).digest('hex'),
          submittedVia: 'admin',
          status: 'linked',
          statusDetail: 'Transcribed from the original poster; verify details with the organiser',
        })
        .returning({ id: sourceAnnouncements.id });
      await tx.insert(competitionSources).values({ competitionId: id, announcementId: ann!.id, isPrimary: true, matchedBy: 'manual' });
      await tx.insert(adminReviews).values({
        type: 'verification',
        competitionId: id,
        reasons: ['Seed record: verify against the original poster/source. Eligibility and registration link were not stated and are intentionally empty.'],
      });
    });
  }

  if (opts.adminEmail && opts.adminPassword) {
    const email = opts.adminEmail.toLowerCase();
    const found = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (!found) {
      const [u] = await db.insert(users).values({ email, passwordHash: await hashPassword(opts.adminPassword), displayName: 'Admin', role: 'admin' }).returning();
      await db.insert(userProfiles).values({ userId: u!.id, city: 'Pune', state: 'Maharashtra' });
      await db.insert(userPreferences).values({ userId: u!.id, preferredCities: ['Pune'], preferredStates: ['Maharashtra'], allIndia: true });
      await db.insert(notificationPreferences).values({ userId: u!.id });
    } else if (found.role !== 'admin') {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, found.id));
    }
  }

  if (opts.demo) {
    const email = 'singer@example.com';
    if (!(await db.query.users.findFirst({ where: eq(users.email, email) }))) {
      const [u] = await db.insert(users).values({ email, passwordHash: await hashPassword('surtaal-demo-123'), displayName: 'Demo Singer' }).returning();
      await db.insert(userProfiles).values({ userId: u!.id, city: 'Pune', state: 'Maharashtra', birthDate: '2001-08-15', gender: 'female', experienceLevel: 'intermediate', isStudent: false, onboardedAt: new Date() });
      await db.insert(userPreferences).values({ userId: u!.id, preferredCities: ['Pune', 'Mumbai'], preferredStates: ['Maharashtra'], allIndia: false, willingToTravel: true, styles: ['bollywood_playback', 'marathi', 'semi_classical', 'patriotic'], allStyles: false });
      await db.insert(notificationPreferences).values({ userId: u!.id });
    }
  }

  await recomputeMatches(db, todayInIndia());
}

if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  const env = loadEnv();
  const handle = createDb(env.DATABASE_URL, { ssl: env.DATABASE_SSL, max: 2 });
  runMigrations(env.DATABASE_URL, env.DATABASE_SSL)
    .then(() =>
      seed(handle.db, {
        adminEmail: process.env.SEED_ADMIN_EMAIL,
        adminPassword: process.env.SEED_ADMIN_PASSWORD,
        demo: process.argv.includes('--demo'),
        brandName: env.BRAND_NAME,
      }),
    )
    .then(() => console.log('✓ seed complete'))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => handle.close());
}
