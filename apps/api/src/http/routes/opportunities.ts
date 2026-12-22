import { Router } from 'express';
import { correctionSchema, opportunityQuerySchema, trackingUpdateSchema } from '@surtaal/shared';
import type { AppContext } from '../../context';
import { dashboardStats, getOpportunityDetail, listOpportunities } from '../../services/competitions/read';
import { submitCorrection, updateTracking } from '../../services/tracking';
import { HttpError, parse, requireAuth, uuidParam } from '../middleware';

export function opportunityRoutes(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth);

  r.get('/', async (req, res) => {
    const q = parse(opportunityQuerySchema, req.query);
    res.json(await listOpportunities(ctx.db, req.user!.id, q, ctx.today(), ctx.now(), { includeUnderReview: req.user!.role === 'admin' && req.query.includeUnderReview === 'true' }));
  });

  r.get('/stats', async (req, res) => {
    res.json(await dashboardStats(ctx.db, req.user!.id, ctx.today(), ctx.now()));
  });

  r.get('/:idOrSlug', async (req, res) => {
    const id = String(req.params.idOrSlug).slice(0, 120);
    const detail = await getOpportunityDetail(ctx.db, req.user!.id, id, ctx.today(), ctx.now());
    if (!detail || detail.status === 'rejected' || (detail.status === 'merged' && req.user!.role !== 'admin')) throw new HttpError(404, 'Opportunity not found');
    res.json(detail);
  });

  r.patch('/:id/tracking', async (req, res) => {
    const id = uuidParam(req);
    const result = await updateTracking(ctx, req.user!.id, id, parse(trackingUpdateSchema, req.body));
    res.json(result);
  });

  r.post('/:id/corrections', async (req, res) => {
    const id = uuidParam(req);
    const row = await submitCorrection(ctx, req.user!.id, id, parse(correctionSchema, req.body));
    res.status(201).json({ id: row.id, status: 'pending' });
  });

  return r;
}
