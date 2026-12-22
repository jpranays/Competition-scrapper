import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assertSafeUrl, isPublicAddress, safeFetch, UnsafeUrlError, FetchFailedError } from '../../src/lib/safe-fetch';
import { differenceHash, hammingDistance, normalizeImage, sniffMime } from '../../src/lib/images';
import { hashPassword, verifyPassword } from '../../src/services/auth/password';
import { decodeQrCodes, qrLinks } from '../../src/lib/qr';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

describe('SSRF protection', () => {
  it('classifies addresses', () => {
    expect(isPublicAddress('8.8.8.8')).toBe(true);
    for (const a of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fd00::1', '0.0.0.0']) {
      expect(isPublicAddress(a), a).toBe(false);
    }
  });

  it('rejects dangerous URLs before connecting', () => {
    for (const u of ['file:///etc/passwd', 'http://localhost/', 'http://169.254.169.254/latest/meta-data', 'http://[::1]/', 'http://user:pw@example.com/', 'http://example.com:6379/', 'gopher://x']) {
      expect(() => assertSafeUrl(u), u).toThrow(UnsafeUrlError);
    }
    expect(assertSafeUrl('https://example.com/a').hostname).toBe('example.com');
  });

  describe('against a local server', () => {
    let server: http.Server;
    let base: string;
    beforeAll(async () => {
      server = http.createServer((req, res) => {
        if (req.url === '/redirect-internal') return res.writeHead(302, { location: 'http://169.254.169.254/' }).end();
        if (req.url === '/big') return res.writeHead(200, { 'content-type': 'text/html' }).end('x'.repeat(5000));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<h1>ok</h1>');
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => new Promise<void>((r) => server.close(() => r())));
    const opts = { userAgent: 'test', timeoutMs: 3000, maxBytes: 1000 };

    it('blocks private hosts by default', async () => {
      await expect(safeFetch(`${base}/`, opts)).rejects.toBeInstanceOf(UnsafeUrlError);
    });
    it('fetches when private access is explicitly allowed (tests only)', async () => {
      const r = await safeFetch(`${base}/`, { ...opts, allowPrivate: true });
      expect(r.body.toString()).toContain('ok');
      expect(r.contentType).toBe('text/html');
    });
    it('re-validates redirect targets', async () => {
      await expect(safeFetch(`${base}/redirect-internal`, { ...opts, allowPrivate: false })).rejects.toBeInstanceOf(UnsafeUrlError);
    });
    it('caps response size', async () => {
      await expect(safeFetch(`${base}/big`, { ...opts, allowPrivate: true })).rejects.toBeInstanceOf(FetchFailedError);
    });
  });
});

describe('image handling', () => {
  it('re-encodes images to WebP and strips metadata', async () => {
    const png = await sharp({ create: { width: 400, height: 300, channels: 3, background: '#c33' } })
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-gps' } } })
      .png()
      .toBuffer();
    const out = await normalizeImage(png, 200);
    expect(out.mimeType).toBe('image/webp');
    expect(Math.max(out.width, out.height)).toBe(200);
    expect(out.data.includes(Buffer.from('secret-gps'))).toBe(false);
    expect(out.dhash).toMatch(/^[0-9a-f]{16}$/);
  });

  it('rejects non-images', async () => {
    await expect(normalizeImage(Buffer.from('<?php echo 1; ?>'))).rejects.toThrow();
    expect(sniffMime(Buffer.from('%PDF-1.7 ........'))).toBe('application/pdf');
  });

  it('perceptual hash is stable under resizing', async () => {
    const img = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#000' } })
      .composite([{ input: Buffer.from('<svg width="300" height="300"><rect x="0" y="0" width="150" height="300" fill="#fff"/></svg>') }])
      .png()
      .toBuffer();
    const small = await sharp(img).resize(120).jpeg({ quality: 60 }).toBuffer();
    expect(hammingDistance(await differenceHash(img), await differenceHash(small))).toBeLessThanOrEqual(4);
  });
});

describe('password hashing', () => {
  it('hashes and verifies with scrypt', async () => {
    const h = await hashPassword('correct horse battery staple');
    expect(h).toMatch(/^scrypt\$/);
    expect(await verifyPassword('correct horse battery staple', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
  });
});

describe('QR codes on posters', () => {
  it('reads the registration link from the real GenZ Vande Mataram poster', async () => {
    const poster = fs.readFileSync(path.join(__dirname, '../fixtures/genz-vande-mataram-poster.png'));
    expect(qrLinks(await decodeQrCodes(poster))).toEqual(['https://vandemataram2027.org/college']);
  });

  it('ignores non-link payloads', () => {
    expect(qrLinks(['upi://pay?pa=x@y', 'hello', 'www.example.org/form'])).toEqual(['https://www.example.org/form']);
  });
});
