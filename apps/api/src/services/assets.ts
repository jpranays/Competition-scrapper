import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { DbOrTx } from '../db/client';
import { assets } from '../db/schema';
import { normalizeImage, sniffMime } from '../lib/images';

export class UnsupportedMediaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedMediaError';
  }
}

export interface StoredAsset {
  id: string;
  mimeType: string;
  /** Perceptual hash for images; null for PDFs/videos. */
  dhash: string | null;
  sha256: string;
}

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

/**
 * Validate and store an uploaded/fetched media file. The declared MIME type is
 * ignored; the type is sniffed from magic bytes. Images are re-encoded to WebP.
 */
export async function storeMedia(db: DbOrTx, input: Buffer, originalFilename?: string | null): Promise<StoredAsset> {
  const sniffed = sniffMime(input);
  if (!sniffed) throw new UnsupportedMediaError('Unsupported file type. Send a JPG/PNG/WebP image, a PDF, or a short MP4 video.');
  let data: Buffer;
  let mimeType: string;
  let width: number | null = null;
  let height: number | null = null;
  let dhash: string | null = null;
  if (sniffed.startsWith('image/')) {
    try {
      const img = await normalizeImage(input);
      ({ data, mimeType, width, height, dhash } = img);
    } catch {
      throw new UnsupportedMediaError('The image could not be read. Try a JPG or PNG screenshot.');
    }
  } else if (sniffed === 'application/pdf') {
    if (input.length > MAX_PDF_BYTES) throw new UnsupportedMediaError('PDF is larger than 10 MB');
    data = input;
    mimeType = sniffed;
  } else if (sniffed === 'video/mp4') {
    if (input.length > MAX_VIDEO_BYTES) throw new UnsupportedMediaError('Video is larger than 15 MB; send a screenshot of the poster instead');
    data = input;
    mimeType = sniffed;
  } else {
    throw new UnsupportedMediaError('Unsupported file type');
  }
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  const existing = await db.query.assets.findFirst({ where: eq(assets.sha256, sha256), columns: { id: true, mimeType: true } });
  if (existing) return { id: existing.id, mimeType: existing.mimeType, dhash, sha256 };
  const [row] = await db
    .insert(assets)
    .values({ sha256, mimeType, bytes: data.length, width, height, data, originalFilename: originalFilename?.slice(0, 200) ?? null })
    .onConflictDoUpdate({ target: assets.sha256, set: { sha256 } })
    .returning({ id: assets.id });
  return { id: row!.id, mimeType, dhash, sha256 };
}

export async function loadAsset(db: DbOrTx, id: string) {
  return db.query.assets.findFirst({ where: eq(assets.id, id) });
}

export const assetUrl = (id: string | null | undefined) => (id ? `/api/assets/${id}` : null);
