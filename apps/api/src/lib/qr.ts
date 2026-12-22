import jsQR from 'jsqr';
import sharp from 'sharp';

/**
 * Decode QR codes printed on a poster. Indian competition posters often put the
 * registration form behind a QR code, so the link is literally part of the poster.
 * jsQR finds one code per pass, so we scan the whole image and then each quadrant.
 */
export async function decodeQrCodes(image: Buffer, max = 3): Promise<string[]> {
  const meta = await sharp(image).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) return [];
  const regions = [
    { left: 0, top: 0, width: w, height: h },
    { left: Math.floor(w / 2), top: Math.floor(h / 2), width: Math.ceil(w / 2), height: Math.ceil(h / 2) },
    { left: 0, top: Math.floor(h / 2), width: Math.floor(w / 2), height: Math.ceil(h / 2) },
    { left: Math.floor(w / 2), top: 0, width: Math.ceil(w / 2), height: Math.floor(h / 2) },
    { left: 0, top: 0, width: Math.floor(w / 2), height: Math.floor(h / 2) },
  ];
  const found = new Set<string>();
  for (const r of regions) {
    if (found.size >= max || r.width < 40 || r.height < 40) continue;
    try {
      // Upscale small regions: printed QR codes on phone screenshots are often tiny.
      const target = Math.min(1600, Math.max(r.width, 800));
      const { data, info } = await sharp(image).extract(r).resize({ width: target }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const code = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), info.width, info.height, { inversionAttempts: 'attemptBoth' });
      if (code?.data) found.add(code.data.trim());
    } catch {
      // Unreadable region; keep scanning the others.
    }
  }
  return [...found];
}

/** QR payloads that are web links we may follow. */
export function qrLinks(payloads: string[]): string[] {
  return payloads
    .map((p) => (/^www\./i.test(p) ? `https://${p}` : p))
    .filter((p) => {
      try {
        const u = new URL(p);
        return u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        return false;
      }
    });
}
