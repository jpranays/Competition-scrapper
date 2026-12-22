import crypto from 'node:crypto';
import { and, eq, gte, isNull, notInArray, or, sql } from 'drizzle-orm';
import { formatIsoDate, type SourcePlatform } from '@surtaal/shared';
import type { AppContext } from '../../context';
import {
  adminReviews,
  aiExtractionLogs,
  competitionRegistrations,
  competitionRounds,
  competitionSources,
  competitions,
  organizers,
  sourceAnnouncements,
} from '../../db/schema';
import { parseHtml } from '../../lib/html';
import { appLink } from '../../lib/links';
import { normalizeUrl } from '../../lib/normalize';
import { decodeQrCodes, qrLinks } from '../../lib/qr';
import { FetchFailedError, safeFetch, UnsafeUrlError } from '../../lib/safe-fetch';
import { loadAsset, storeMedia, UnsupportedMediaError } from '../assets';
import { decideDuplicate, type DedupeRecord } from '../dedupe';
import { singingRelevance } from '../extraction/heuristic';
import { outsideIndia } from '../discovery/region';
import { recomputeMatches } from '../match-store';
import { queueNewMatchNotifications, queueUpdateNotifications } from '../notifications/notifications';
import { getSettings } from '../settings';
import { createCompetition, extractionToInput, loadCompetitionInput, mapProvenance, mergeInputs, replaceCompetition } from '../competitions/write';
import { escapeHtml } from '../notifications/channels';
import { isAllowedByRobots } from '../discovery/robots';

/* Create ---------------------------------------------------------------------- */

export interface NewAnnouncement {
  platform: SourcePlatform;
  url?: string | null;
  title?: string | null;
  text?: string | null;
  media?: { data: Buffer; filename?: string | null } | null;
  mediaUrl?: string | null;
  sourceId?: string | null;
  discoveryJobId?: string | null;
  submittedByUserId?: string | null;
  submittedVia: 'web' | 'telegram' | 'discovery' | 'admin';
  replyChatId?: string | null;
  publishedAt?: Date | null;
  /** Set false to store without processing (e.g. a source link for a manually added competition). */
  enqueue?: boolean;
}

/** Platforms whose pages we never fetch automatically (terms of service / login walls). */
const NO_FETCH_HOSTS = /(^|\.)(instagram\.com|facebook\.com|fb\.com|fb\.watch|threads\.net|whatsapp\.com|wa\.me)$/i;

export function platformForUrl(url: string | null | undefined): SourcePlatform | null {
  if (!url) return null;
  try {
    const h = new URL(url).hostname.toLowerCase();
    if (/(^|\.)instagram\.com$/.test(h)) return 'instagram';
    if (/(^|\.)(facebook\.com|fb\.com|fb\.watch)$/.test(h)) return 'facebook';
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(h)) return 'youtube';
    if (/(^|\.)(t\.me|telegram\.me)$/.test(h)) return 'telegram';
    if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return 'whatsapp';
    return 'website';
  } catch {
    return null;
  }
}

export async function createAnnouncement(ctx: AppContext, input: NewAnnouncement): Promise<{ id: string; duplicate: boolean }> {
  const normalizedUrl = input.url ? normalizeUrl(input.url) : null;
  let asset: { id: string; dhash: string | null; sha256: string } | null = null;
  if (input.media) asset = await storeMedia(ctx.db, input.media.data, input.media.filename);
  const text = input.text?.trim().slice(0, 20_000) || null;
  const contentHash = crypto
    .createHash('sha256')
    .update([normalizedUrl ?? '', text ?? '', asset?.sha256 ?? '', input.mediaUrl ?? ''].join('\u0000'))
    .digest('hex');

  const [row] = await ctx.db
    .insert(sourceAnnouncements)
    .values({
      platform: input.platform,
      url: input.url ?? null,
      normalizedUrl,
      title: input.title?.slice(0, 500) ?? null,
      rawText: text,
      imageAssetId: asset?.id ?? null,
      imageHash: asset?.dhash ?? null,
      mediaUrl: input.mediaUrl ?? null,
      contentHash,
      sourceId: input.sourceId ?? null,
      discoveryJobId: input.discoveryJobId ?? null,
      submittedByUserId: input.submittedByUserId ?? null,
      submittedVia: input.submittedVia,
      replyChatId: input.replyChatId ?? null,
      publishedAt: input.publishedAt ?? null,
    })
    .onConflictDoNothing({ target: sourceAnnouncements.contentHash })
    .returning({ id: sourceAnnouncements.id });

  if (!row) {
    const existing = await ctx.db.query.sourceAnnouncements.findFirst({ where: eq(sourceAnnouncements.contentHash, contentHash), columns: { id: true } });
    return { id: existing!.id, duplicate: true };
  }
  if (input.enqueue !== false) await ctx.queue.send('process-announcement', { announcementId: row.id }, { singletonKey: row.id });
  return { id: row.id, duplicate: false };
}

/* Process --------------------------------------------------------------------- */

export interface ProcessResult {
  status: 'linked' | 'needs_review' | 'not_relevant' | 'failed';
  competitionId?: string;
  action?: 'created' | 'merged' | 'review';
  message: string;
}

async function fetchPage(ctx: AppContext, url: string, respectRobots: boolean) {
  if (respectRobots && !(await isAllowedByRobots(ctx, url))) throw new FetchFailedError('Disallowed by robots.txt');
  const res = await safeFetch(url, { ...ctx.fetchOptions, accept: ['text/html', 'application/xhtml+xml', 'text/plain', 'image/*', 'application/pdf'] });
  if (res.contentType.startsWith('image/') || res.contentType === 'application/pdf') return { media: res.body, page: null, finalUrl: res.url };
  const page = res.contentType === 'text/plain' ? { title: null, description: null, text: res.body.toString('utf8').slice(0, 50_000), images: [], links: [], publishedAt: null } : parseHtml(res.body.toString('utf8'), res.url);
  return { media: null, page, finalUrl: res.url };
}

async function fetchImage(ctx: AppContext, url: string): Promise<Buffer | null> {
  try {
    const res = await safeFetch(url, { ...ctx.fetchOptions, maxBytes: Math.min(ctx.fetchOptions.maxBytes, 8 * 1024 * 1024), accept: ['image/*'] });
    return res.body;
  } catch (err) {
    ctx.logger.debug({ err, url }, 'poster fetch failed');
    return null;
  }
}

async function dedupeCandidates(ctx: AppContext): Promise<(DedupeRecord & { id: string })[]> {
  const horizon = new Date(ctx.now().getTime() - 120 * 86_400_000).toISOString().slice(0, 10);
  const rows = await ctx.db
    .select({
      id: competitions.id,
      title: competitions.title,
      organizerName: organizers.name,
      city: competitions.city,
      finaleDate: competitions.finaleDate,
      deadline: competitionRegistrations.deadline,
      registrationUrl: competitionRegistrations.url,
      phones: competitionRegistrations.phones,
      emails: competitionRegistrations.emails,
      posterHash: competitions.posterHash,
      embedding: competitions.embedding,
      roundDates: sql<string[]>`coalesce((select array_agg(distinct d) from (select ${competitionRounds.startDate}::text d from ${competitionRounds} where ${competitionRounds.competitionId} = ${competitions.id} and ${competitionRounds.startDate} is not null union select ${competitionRounds.endDate}::text from ${competitionRounds} where ${competitionRounds.competitionId} = ${competitions.id} and ${competitionRounds.endDate} is not null) x), '{}')`,
      sourceUrls: sql<string[]>`coalesce((select array_agg(${sourceAnnouncements.url}) from ${competitionSources} join ${sourceAnnouncements} on ${sourceAnnouncements.id} = ${competitionSources.announcementId} where ${competitionSources.competitionId} = ${competitions.id} and ${sourceAnnouncements.url} is not null), '{}')`,
    })
    .from(competitions)
    .leftJoin(organizers, eq(organizers.id, competitions.organizerId))
    .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
    .where(
      and(
        notInArray(competitions.status, ['rejected', 'merged']),
        or(gte(competitions.lastSeenAt, new Date(`${horizon}T00:00:00Z`)), gte(competitions.finaleDate, horizon), gte(competitionRegistrations.deadline, horizon), isNull(competitions.finaleDate)),
      ),
    )
    .limit(2000);
  return rows.map((r) => ({
    ...r,
    deadline: r.deadline ?? null,
    registrationUrl: r.registrationUrl ?? null,
    phones: r.phones ?? [],
    emails: r.emails ?? [],
    embedding: r.embedding ?? null,
  }));
}

export async function processAnnouncement(ctx: AppContext, announcementId: string): Promise<ProcessResult> {
  const ann = await ctx.db.query.sourceAnnouncements.findFirst({ where: eq(sourceAnnouncements.id, announcementId) });
  if (!ann) return { status: 'failed', message: 'Announcement not found' };
  if (['linked', 'not_relevant'].includes(ann.status)) {
    const link = await ctx.db.query.competitionSources.findFirst({ where: eq(competitionSources.announcementId, ann.id) });
    return { status: ann.status as 'linked' | 'not_relevant', competitionId: link?.competitionId, message: 'Already processed' };
  }
  await ctx.db.update(sourceAnnouncements).set({ status: 'processing', attempts: sql`${sourceAnnouncements.attempts} + 1` }).where(eq(sourceAnnouncements.id, ann.id));

  const finish = async (result: ProcessResult) => {
    await ctx.db
      .update(sourceAnnouncements)
      .set({ status: result.status, statusDetail: result.message.slice(0, 1000), processedAt: ctx.now() })
      .where(eq(sourceAnnouncements.id, ann.id));
    await replyToSubmitter(ctx, ann.replyChatId, result);
    return result;
  };

  try {
    const fromDiscovery = ann.submittedVia === 'discovery';
    let text = [ann.title, ann.rawText].filter(Boolean).join('\n');
    let knownUrls: string[] = [];
    let mediaAssetId = ann.imageAssetId;
    let mediaHash = ann.imageHash;

    // 1. Retrieve permitted content
    const host = ann.url ? safeHost(ann.url) : null;
    const canFetch = ann.url && host && !NO_FETCH_HOSTS.test(host);
    if (ann.url && !canFetch && !mediaAssetId && !ann.rawText?.trim()) {
      return finish({
        status: 'failed',
        message:
          'Instagram/Facebook posts cannot be read automatically. Please forward or upload a screenshot of the poster together with the link — the link will be kept as the original source.',
      });
    }
    if (canFetch && !mediaAssetId && (fromDiscovery ? (ann.rawText?.length ?? 0) < 2000 : true)) {
      try {
        const fetched = await fetchPage(ctx, ann.url!, fromDiscovery);
        if (fetched.media) {
          const stored = await storeMedia(ctx.db, fetched.media);
          mediaAssetId = stored.id;
          mediaHash = stored.dhash;
        } else if (fetched.page) {
          // The page's own title is usually better than a search-result or link title.
          text = [fetched.page.title, ann.title, ann.rawText, fetched.page.description, fetched.page.text].filter(Boolean).join('\n');
          knownUrls = fetched.page.links.map((l) => l.href);
          const posterUrl = fetched.page.images[0];
          if (posterUrl && !mediaAssetId) {
            const img = await fetchImage(ctx, posterUrl);
            if (img) {
              try {
                const stored = await storeMedia(ctx.db, img);
                mediaAssetId = stored.id;
                mediaHash = stored.dhash;
              } catch (e) {
                if (!(e instanceof UnsupportedMediaError)) throw e;
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof UnsafeUrlError) return finish({ status: 'failed', message: `URL rejected: ${err.message}` });
        if (!(err instanceof FetchFailedError) || !text.trim()) {
          if (!(err instanceof FetchFailedError)) throw err;
          return finish({ status: 'failed', message: `Could not retrieve the page (${err.message}).` });
        }
        ctx.logger.info({ url: ann.url, err: err.message }, 'page fetch failed; using snippet text');
      }
    }
    if (!mediaAssetId && ann.mediaUrl) {
      const img = await fetchImage(ctx, ann.mediaUrl);
      if (img) {
        try {
          const stored = await storeMedia(ctx.db, img);
          mediaAssetId = stored.id;
          mediaHash = stored.dhash;
        } catch (e) {
          if (!(e instanceof UnsupportedMediaError)) throw e;
        }
      }
    }
    if (mediaAssetId !== ann.imageAssetId) await ctx.db.update(sourceAnnouncements).set({ imageAssetId: mediaAssetId, imageHash: mediaHash }).where(eq(sourceAnnouncements.id, ann.id));

    // 2. Cheap relevance pre-filter for automatically discovered text-only items (saves AI calls)
    if (fromDiscovery && !mediaAssetId && singingRelevance(text) < 0.35) {
      return finish({ status: 'not_relevant', message: 'Pre-filter: no singing-competition signals in text' });
    }
    if (!text.trim() && !mediaAssetId) return finish({ status: 'failed', message: 'Nothing to analyse: no text, link or media.' });

    // 3. QR codes on the poster: the registration form is often only reachable this way.
    const media = mediaAssetId ? await loadAsset(ctx.db, mediaAssetId) : null;
    let qrUrl: string | null = null;
    let qrPageIsRegistration = false;
    if (media?.mimeType.startsWith('image/')) {
      const links = qrLinks(await decodeQrCodes(media.data).catch(() => []));
      for (const link of links.slice(0, 2)) {
        knownUrls.push(link);
        text += `\nQR code on the poster links to: ${link}`;
        qrUrl ??= link;
        const host = safeHost(link);
        if (!host || NO_FETCH_HOSTS.test(host)) continue;
        try {
          const linked = await fetchPage(ctx, link, fromDiscovery);
          if (linked.page) {
            const body = [linked.page.title, linked.page.description, linked.page.text.slice(0, 15_000)].filter(Boolean).join('\n');
            text += `\n\n--- Page linked from the poster's QR code (${linked.finalUrl}) ---\n${body}`;
            knownUrls.push(linked.finalUrl, ...linked.page.links.map((l) => l.href));
            if (link === qrUrl && /regist|sign[\s-]?up|apply|enrol|nomination form/i.test(body.slice(0, 8000))) qrPageIsRegistration = true;
          }
        } catch (err) {
          ctx.logger.info({ url: link, err: (err as Error).message }, 'QR link could not be fetched; keeping the link only');
        }
      }
    }

    // 4. AI extraction (+ OCR/heuristic fallback), validated and grounded
    const outcome = await ctx.extraction.extract({
      text,
      sourceLabel: `${ann.platform}${ann.url ? ` ${ann.url}` : ''}`,
      sourceUrl: ann.url,
      media: media ? [{ mimeType: media.mimeType, data: media.data }] : [],
      knownUrls,
      referenceDate: ctx.today(),
    });
    await ctx.db.insert(aiExtractionLogs).values({
      announcementId: ann.id,
      provider: outcome.provider,
      model: outcome.model,
      promptVersion: outcome.promptVersion,
      inputKind: outcome.inputKind,
      rawOutput: outcome.rawOutput as object,
      validated: outcome.result.validated,
      validationIssues: outcome.result.issues.slice(0, 50),
      confidence: outcome.result.confidence,
      durationMs: outcome.durationMs,
      inputTokens: outcome.inputTokens ?? null,
      outputTokens: outcome.outputTokens ?? null,
      error: outcome.error ?? null,
    });

    const ex = outcome.result.extraction;
    // A QR code that opens a registration form is the registration link printed on the poster.
    if (!ex.registration.url && qrUrl && qrPageIsRegistration) {
      ex.registration.url = qrUrl;
      outcome.result.provenance['registration.url'] = 'stated';
    }
    if (!ex.is_singing_opportunity) {
      return finish({ status: 'not_relevant', message: ex.relevance_reason || 'Not a singing competition or audition' });
    }
    const abroad = fromDiscovery ? outsideIndia(ex) : null;
    if (abroad) return finish({ status: 'not_relevant', message: abroad });
    // Require at least one actionable fact (a date, a contact or a link) before creating a record.
    const actionable =
      ex.registration.deadline || ex.final_event.date || ex.rounds.some((r) => r.start_date || r.end_date) || ex.registration.phones.length || ex.registration.emails.length || ex.registration.url;
    if (!ex.title || !actionable) {
      return finish(
        fromDiscovery
          ? { status: 'not_relevant', message: 'Insufficient details (no dates, contacts or registration link)' }
          : { status: 'needs_review', message: 'Looks like a singing opportunity but too little could be read (no dates or contacts). Try a clearer screenshot or add the caption text.' },
      );
    }

    // 4. Validate → normalise → duplicate check
    const input = extractionToInput(ex, ann.url);
    const provenance = mapProvenance(outcome.result.provenance);
    const embedding = await ctx.extraction.embed([input.title, input.organizerName, input.city, input.description, ex.original_text?.slice(0, 2000)].filter(Boolean).join('\n'));
    const subject: DedupeRecord = {
      title: input.title,
      organizerName: input.organizerName,
      city: input.city,
      finaleDate: input.finaleDate,
      deadline: input.registration.deadline,
      roundDates: input.rounds.flatMap((r) => [r.startDate, r.endDate]).filter((d): d is string => !!d),
      registrationUrl: input.registration.url,
      sourceUrls: ann.url ? [ann.url] : [],
      phones: input.registration.phones,
      emails: input.registration.emails,
      posterHash: mediaHash,
      embedding,
    };
    const settings = await getSettings(ctx.db);
    const decision = decideDuplicate(subject, await dedupeCandidates(ctx), { autoMerge: settings.autoMergeThreshold, review: settings.reviewThreshold });

    // 5. Save
    let competitionId: string;
    let importantChanges: string[] = [];
    let mergeConflicts: { label: string }[] = [];
    let action: ProcessResult['action'];
    await ctx.db.transaction(async (tx) => {
      if (decision.action === 'merge') {
        competitionId = decision.competitionId;
        const current = await loadCompetitionInput(tx, competitionId);
        const merged = mergeInputs(current!.input, input, current!.competition.provenance, provenance);
        importantChanges = merged.importantChanges;
        mergeConflicts = merged.conflicts;
        if (merged.conflicts.length) {
          // Two sources state different facts: keep the existing value, ask a human.
          await tx.insert(adminReviews).values({
            type: 'verification',
            competitionId,
            announcementId: ann.id,
            reasons: merged.conflicts.map((c) => `Sources disagree on ${c.label}: listing says ${c.existing}, new ${ann.platform} source says ${c.incoming}`),
          });
        }
        await replaceCompetition(tx, competitionId, merged.merged, {
          provenance: merged.provenance,
          posterAssetId: current!.competition.posterAssetId ?? mediaAssetId,
          posterHash: current!.competition.posterHash ?? mediaHash,
          originalText: current!.competition.originalText ?? ex.original_text,
          embedding: current!.competition.embedding ?? embedding,
          confidence: Math.max(current!.competition.confidence ?? 0, outcome.result.confidence),
        });
        await tx.insert(competitionSources).values({ competitionId, announcementId: ann.id, matchedBy: 'auto_merge', similarity: decision.score.score }).onConflictDoNothing();
        action = 'merged';
      } else {
        const underReview = decision.action === 'review';
        competitionId = await createCompetition(tx, input, {
          status: underReview ? 'under_review' : 'discovered',
          verificationStatus: 'needs_verification',
          provenance,
          confidence: outcome.result.confidence,
          originalText: ex.original_text,
          posterAssetId: mediaAssetId,
          posterHash: mediaHash,
          embedding,
          extractedAt: ctx.now(),
        });
        await tx.insert(competitionSources).values({ competitionId, announcementId: ann.id, isPrimary: true, matchedBy: 'created' });
        if (underReview) {
          await tx.insert(adminReviews).values({
            type: 'possible_duplicate',
            competitionId,
            candidateCompetitionId: decision.competitionId,
            announcementId: ann.id,
            similarity: decision.score.score,
            reasons: [...decision.score.reasons, ...decision.score.conflicts.map((c) => `Conflict: ${c}`)],
          });
          action = 'review';
        } else {
          action = 'created';
          if (outcome.result.confidence < 0.5 || outcome.result.issues.length > 3) {
            await tx.insert(adminReviews).values({
              type: 'low_confidence',
              competitionId,
              announcementId: ann.id,
              reasons: [`Confidence ${Math.round(outcome.result.confidence * 100)}% via ${outcome.provider}`, ...outcome.result.issues.slice(0, 10)],
            });
          }
        }
      }
    });

    // 6. Match against users, 7. notify
    await recomputeMatches(ctx.db, ctx.today(), { competitionId: competitionId! });
    if (action === 'created') await queueNewMatchNotifications(ctx, competitionId!);
    if (action === 'merged' && importantChanges.length) await queueUpdateNotifications(ctx, competitionId!, importantChanges);

    const msg =
      action === 'merged'
        ? `Matched an existing opportunity (${Math.round((decision as { score: { score: number } }).score.score * 100)}% similar); new details merged.${mergeConflicts.length ? ` Conflicting ${mergeConflicts.map((c) => c.label).join(', ')} sent for review.` : ''}`
        : action === 'review'
          ? 'Saved for review: it may duplicate an existing opportunity.'
          : `New opportunity saved (confidence ${Math.round(outcome.result.confidence * 100)}%).`;
    return finish({ status: action === 'review' ? 'needs_review' : 'linked', competitionId: competitionId!, action, message: msg });
  } catch (err) {
    ctx.logger.error({ err, announcementId }, 'announcement processing failed');
    if (err instanceof UnsupportedMediaError) return finish({ status: 'failed', message: err.message });
    await ctx.db.update(sourceAnnouncements).set({ status: 'pending', statusDetail: err instanceof Error ? err.message.slice(0, 500) : 'error' }).where(eq(sourceAnnouncements.id, ann.id));
    throw err; // let the job queue retry
  }
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Send the extraction result back to the Telegram chat that submitted the item. */
async function replyToSubmitter(ctx: AppContext, chatId: string | null, result: ProcessResult) {
  if (!chatId || !ctx.telegram) return;
  try {
    if (result.competitionId && result.status !== 'failed') {
      const [c] = await ctx.db
        .select({ title: competitions.title, deadline: competitionRegistrations.deadline, finale: competitions.finaleDate, city: competitions.city, prize: competitions.totalPrizeInr, url: competitionRegistrations.url })
        .from(competitions)
        .leftJoin(competitionRegistrations, eq(competitionRegistrations.competitionId, competitions.id))
        .where(eq(competitions.id, result.competitionId));
      const lines = [
        `✅ <b>${escapeHtml(c?.title ?? 'Opportunity')}</b>`,
        escapeHtml(result.message),
        c?.deadline ? `Deadline: ${formatIsoDate(c.deadline)}` : 'Deadline: not stated',
        c?.finale ? `Finale: ${formatIsoDate(c.finale)}` : null,
        c?.city ? `City: ${escapeHtml(c.city)}` : null,
      ].filter(Boolean);
      const { InlineKeyboard } = await import('grammy');
      const open = appLink(ctx.env.APP_URL, `/opportunities/${result.competitionId}`);
      const kb = (open ? new InlineKeyboard().url('🔎 Open', open) : new InlineKeyboard()).text('⭐ Save', `save:${result.competitionId}`);
      await ctx.telegram.sendText(chatId, lines.join('\n'), kb);
    } else {
      const icon = result.status === 'not_relevant' ? 'ℹ️' : '⚠️';
      await ctx.telegram.sendText(chatId, `${icon} ${escapeHtml(result.message)}`);
    }
  } catch (err) {
    ctx.logger.warn({ err }, 'telegram reply failed');
  }
}
