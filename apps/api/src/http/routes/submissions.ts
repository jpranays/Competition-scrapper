import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq } from 'drizzle-orm';
import { submissionSchema } from '@surtaal/shared';
import type { AppContext } from '../../context';
import { competitionSources, sourceAnnouncements } from '../../db/schema';
import { assetUrl } from '../../services/assets';
import { createAnnouncement, platformForUrl } from '../../services/ingest/pipeline';
import { HttpError, limiters, parse, requireAuth, uuidParam } from '../middleware';

export function submissionRoutes(ctx: AppContext) {
  const r = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: ctx.env.UPLOAD_MAX_BYTES, files: 1, fields: 5, fieldSize: 25_000 },
  });
  r.use(requireAuth);

  /** Submit a poster/PDF, a link (Instagram, website…) and/or pasted text. */
  r.post('/', limiters.submit, upload.single('file'), async (req, res) => {
    const input = parse(submissionSchema, { url: req.body.url || undefined, text: req.body.text || undefined });
    if (!req.file && !input.url && !input.text?.trim()) throw new HttpError(400, 'Add a poster, a link or some text');
    const result = await createAnnouncement(ctx, {
      platform: input.url ? (platformForUrl(input.url) ?? 'manual') : 'manual',
      url: input.url ?? null,
      text: input.text ?? null,
      media: req.file ? { data: req.file.buffer, filename: req.file.originalname } : null,
      submittedVia: 'web',
      submittedByUserId: req.user!.id,
    });
    res.status(result.duplicate ? 200 : 202).json(result);
  });

  r.get('/', async (req, res) => {
    const rows = await ctx.db
      .select({ a: sourceAnnouncements, competitionId: competitionSources.competitionId })
      .from(sourceAnnouncements)
      .leftJoin(competitionSources, eq(competitionSources.announcementId, sourceAnnouncements.id))
      .where(eq(sourceAnnouncements.submittedByUserId, req.user!.id))
      .orderBy(desc(sourceAnnouncements.discoveredAt))
      .limit(30);
    res.json(rows.map(({ a, competitionId }) => serialize(a, competitionId)));
  });

  r.get('/:id', async (req, res) => {
    const id = uuidParam(req);
    const [row] = await ctx.db
      .select({ a: sourceAnnouncements, competitionId: competitionSources.competitionId })
      .from(sourceAnnouncements)
      .leftJoin(competitionSources, eq(competitionSources.announcementId, sourceAnnouncements.id))
      .where(and(eq(sourceAnnouncements.id, id), req.user!.role === 'admin' ? undefined : eq(sourceAnnouncements.submittedByUserId, req.user!.id)));
    if (!row) throw new HttpError(404, 'Submission not found');
    res.json(serialize(row.a, row.competitionId));
  });

  return r;
}

function serialize(a: typeof sourceAnnouncements.$inferSelect, competitionId: string | null) {
  return {
    id: a.id,
    platform: a.platform,
    url: a.url,
    text: a.rawText?.slice(0, 500) ?? null,
    posterUrl: assetUrl(a.imageAssetId),
    status: a.status,
    statusDetail: a.statusDetail,
    competitionId,
    submittedAt: a.discoveredAt.toISOString(),
    processedAt: a.processedAt?.toISOString() ?? null,
  };
}
