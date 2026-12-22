import crypto from 'node:crypto';
import sharp from 'sharp';

export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/avif'];

export interface NormalizedImage {
  data: Buffer;
  mimeType: 'image/webp';
  width: number;
  height: number;
  sha256: string;
  /** 64-bit difference hash (hex) for near-duplicate detection. */
  dhash: string;
}

/**
 * Decode → re-encode as WebP. Re-encoding strips EXIF/GPS metadata and neutralises
 * polyglot files; dimensions are capped to keep storage and AI payloads small.
 * Throws if the buffer is not a decodable image.
 */
export async function normalizeImage(input: Buffer, maxDimension = 2000): Promise<NormalizedImage> {
  const img = sharp(input, { failOn: 'error', limitInputPixels: 80_000_000, animated: false });
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new Error('Unreadable image');
  const { data, info } = await img
    .rotate()
    .resize({ width: maxDimension, height: maxDimension, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  return {
    data,
    mimeType: 'image/webp',
    width: info.width,
    height: info.height,
    sha256: crypto.createHash('sha256').update(data).digest('hex'),
    dhash: await differenceHash(data),
  };
}

/** dHash: 9×8 greyscale, compare adjacent pixels → 64 bits. Robust to resizing/recompression. */
export async function differenceHash(input: Buffer): Promise<string> {
  const pixels = await sharp(input).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = pixels[y * 9 + x]!;
      const right = pixels[y * 9 + x + 1]!;
      bits = (bits << 1n) | (left > right ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, '0');
}

export function hammingDistance(a: string, b: string): number {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (buf.subarray(0, 3).toString('ascii') === 'GIF') return 'image/gif';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (/heic|heix|mif1|msf1/.test(brand)) return 'image/heic';
    if (/avif/.test(brand)) return 'image/avif';
    return 'video/mp4';
  }
  return null;
}
