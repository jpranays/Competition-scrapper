import { Router } from 'express';
import type { AppContext } from '../../context';
import { loadAsset } from '../../services/assets';
import { HttpError, requireAuth, uuidParam } from '../middleware';

export function assetRoutes(ctx: AppContext) {
  const r = Router();
  r.use(requireAuth);
  r.get('/:id', async (req, res) => {
    const asset = await loadAsset(ctx.db, uuidParam(req));
    if (!asset) throw new HttpError(404, 'Not found');
    if (req.get('if-none-match') === `"${asset.sha256}"`) return res.status(304).end();
    res
      .set({
        'Content-Type': asset.mimeType,
        'Content-Length': String(asset.bytes),
        ETag: `"${asset.sha256}"`,
        'Cache-Control': 'private, max-age=604800, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
        ...(asset.mimeType === 'application/pdf' ? { 'Content-Disposition': 'inline; filename="announcement.pdf"' } : {}),
      })
      .send(asset.data);
  });
  return r;
}
