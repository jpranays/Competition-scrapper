import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import QRCode from 'qrcode';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminReviews, aiExtractionLogs, competitionEligibility, competitionRegistrations, competitionSources, competitions } from '../../src/db/schema';
import { aiExtraction, createTestEnv, makePoster, signUp, type TestEnv } from '../helpers';

let t: TestEnv;
let user: Awaited<ReturnType<typeof signUp>>;
let admin: Awaited<ReturnType<typeof signUp>>;
const poster = fs.readFileSync(path.join(__dirname, '../fixtures/genz-vande-mataram.txt'), 'utf8');

let server: http.Server;
let base = '';
beforeAll(async () => {
  // Stands in for an organiser's registration page reached through a poster's QR code.
  server = http.createServer((req, res) => {
    if (req.url === '/college')
      return res
        .writeHead(200, { 'content-type': 'text/html' })
        .end(`<html><head><title>Gen Z Vande Mataram Singing &amp; Music Competition 2027 – Registration</title></head><body><main>
          <h1>Register for the Gen Z Vande Mataram Singing &amp; Music Competition 2027</h1>
          <p>Organised by Nagarik Social Foundation, Pune. Solo and group registration form.</p>
          <p>Any age can take part. Vocalists aged 14 to 30 compete for the prizes.</p>
          <p>Upload your video by 25 December 2026. Grand finale 17 January 2027 in Pune.</p>
          <p>Contact 84840 40982</p></main></body></html>`);
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  t = await createTestEnv({ withAi: true });
  user = await signUp(t.app, 'singer@example.com');
  admin = await signUp(t.app, 'admin@example.com', 'Admin');
});
afterAll(async () => {
  await t.close();
  await new Promise<void>((r) => server.close(() => r()));
});

const seedId = async () => (await t.ctx.db.query.competitions.findFirst({ where: eq(competitions.slug, 'genz-sampurna-vande-mataram-singing-and-music-competition') }))!.id;

describe('submission → extraction → dedupe pipeline', () => {
  it('extracts a poster image with AI and creates a new opportunity with provenance', async () => {
    t.ai.next = () =>
      aiExtraction((e) => {
        e.title = 'Sur Sangram Marathi Gayan Spardha';
        e.organizer = 'Swarsadhana Academy';
        e.styles = ['marathi', 'semi_classical'];
        e.location = { city: 'Nashik', state: 'Maharashtra', country: null, venue: 'Kalidas Kalamandir', mode: 'offline' };
        e.eligibility.min_age = 15;
        e.eligibility.max_age = 35;
        e.registration.deadline = '2027-01-10';
        e.registration.fee_inr = 300;
        e.registration.phones = ['98765 43210'];
        e.registration.url = 'https://forms.gle/made-up-by-model';
        e.final_event.date = '2027-01-24';
        e.prizes.total_prize_inr = 51000;
        e.original_text = 'Sur Sangram Marathi Gayan Spardha\nSwarsadhana Academy, Nashik\nAge 15 to 35\nEntry fee Rs. 300\nLast date 10 January 2027\nFinale 24 January 2027, Kalidas Kalamandir\nPrizes worth ₹51,000\nCall 98765 43210';
      });
    const res = await user.post('/api/submissions').attach('file', await makePoster(), 'poster.png');
    expect(res.status).toBe(202);
    const sub = await user.get(`/api/submissions/${res.body.id}`);
    expect(sub.body.status).toBe('linked');
    expect(t.ai.calls.at(-1)!.parts.some((p) => p.kind === 'media')).toBe(true);

    const detail = (await user.get(`/api/opportunities/${sub.body.competitionId}`)).body;
    expect(detail).toMatchObject({ title: 'Sur Sangram Marathi Gayan Spardha', organizerName: 'Swarsadhana Academy', city: 'Nashik', verificationStatus: 'needs_verification' });
    expect(detail.registration.deadline).toBe('2027-01-10');
    expect(detail.registration.url).toBeNull(); // hallucinated link removed
    expect(detail.registration.phones).toEqual(['9876543210']);
    expect(detail.eligibility).toMatchObject({ minAge: 15, maxAge: 35 });
    expect(detail.provenance.registrationDeadline).toBe('stated');
    expect(detail.posterUrl).toMatch(/^\/api\/assets\//);
    expect(detail.rounds.some((r: { kind: string }) => r.kind === 'final')).toBe(true);

    const img = await user.get(detail.posterUrl);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/webp');

    const logs = await t.ctx.db.select().from(aiExtractionLogs);
    expect(logs.at(-1)!.validationIssues.join(' ')).toMatch(/registration.url/);
  });

  it('merges the same competition announced on another platform and keeps both sources', async () => {
    t.ai.next = () =>
      aiExtraction((e) => {
        e.title = 'Sur Sangram – Marathi Gayan Spardha 2027';
        e.location = { city: 'Nashik', state: null, country: null, venue: null, mode: 'offline' };
        e.registration.deadline = '2027-01-10';
        e.registration.phones = ['9876543210'];
        e.registration.url = 'https://forms.gle/abc123';
        e.final_event.date = '2027-01-24';
        e.original_text = 'Sur Sangram Marathi Gayan Spardha 2027 Register: https://forms.gle/abc123 Last date 10 Jan 2027, call 9876543210, finale 24 Jan 2027';
      });
    const res = await user
      .post('/api/submissions')
      .field('url', 'https://www.instagram.com/p/C123abc/')
      .field('text', 'Sur Sangram Marathi Gayan Spardha 2027 Register: https://forms.gle/abc123')
      .attach('file', await makePoster('#1e3a8a', '#fff'), 'insta.png');
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('linked');
    const detail = (await user.get(`/api/opportunities/${sub.competitionId}`)).body;
    expect(detail.title).toBe('Sur Sangram Marathi Gayan Spardha'); // existing record kept
    expect(detail.sources).toHaveLength(2);
    expect(detail.sources.map((s: { platform: string }) => s.platform)).toContain('instagram');
    expect(detail.registration.url).toBe('https://forms.gle/abc123'); // gap filled from the new source
  });

  it('merges a text submission of the reference poster into the seeded record (heuristic path)', async () => {
    t.ai.next = () => {
      throw new Error('AI unavailable');
    };
    const res = await user.post('/api/submissions').field('text', poster);
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('linked');
    expect(sub.competitionId).toBe(await seedId());
    const logs = await t.ctx.db.select().from(aiExtractionLogs).where(eq(aiExtractionLogs.announcementId, res.body.id));
    expect(logs[0]!.provider).toBe('heuristic');
    expect(logs[0]!.error).toMatch(/AI unavailable/);
  });

  it('follows a QR code on the poster to the registration page and fills the gaps', async () => {
    t.ai.next = () => {
      throw new Error('AI unavailable');
    };
    const qr = await QRCode.toBuffer(`${base}/college`, { width: 260, margin: 2 });
    const poster = await sharp({ create: { width: 800, height: 1100, channels: 3, background: '#fff7ed' } })
      .composite([{ input: qr, left: 520, top: 820 }])
      .png()
      .toBuffer();
    const res = await user.post('/api/submissions').attach('file', poster, 'poster.png');
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('linked');
    const id = await seedId();
    expect(sub.competitionId).toBe(id);
    const reg = await t.ctx.db.query.competitionRegistrations.findFirst({ where: eq(competitionRegistrations.competitionId, id) });
    expect(reg!.url).toBe(`${base}/college`);
    const elig = await t.ctx.db.query.competitionEligibility.findFirst({ where: eq(competitionEligibility.competitionId, id) });
    expect(elig).toMatchObject({ minAge: 14, maxAge: 30 });
    const detail = (await user.get(`/api/opportunities/${id}`)).body;
    expect(detail.provenance.registrationUrl).toBe('stated');
  });

  it('flags conflicting facts between sources for review instead of overwriting', async () => {
    t.ai.next = () => {
      throw new Error('AI unavailable');
    };
    const text = 'GenZ Sampurna Vande Mataram\nSinging and Music Competition\nSubmit your video by 25 December 2026\nGrand Finale : 17 January 2027, Bal Gandharva, Pune\nTotal Cash Prizes worth ₹30,00,000\nContact: 8484040982';
    const res = await user.post('/api/submissions').field('text', text);
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('linked');
    expect(sub.statusDetail).toMatch(/Conflicting prize pool sent for review/);
    const id = await seedId();
    const c = await t.ctx.db.query.competitions.findFirst({ where: eq(competitions.id, id) });
    expect(c!.totalPrizeInr).toBe(300_000); // poster value kept
    const reviews = await t.ctx.db.select().from(adminReviews).where(eq(adminReviews.competitionId, id));
    expect(reviews.some((r) => r.type === 'verification' && r.reasons.some((x) => x.includes('₹3,00,000') && x.includes('₹30,00,000')))).toBe(true);
  });

  it('does not re-process an identical submission', async () => {
    const res = await user.post('/api/submissions').field('text', poster);
    expect(res.status).toBe(200);
    expect(res.body.duplicate).toBe(true);
  });

  it('marks non-singing content as not relevant', async () => {
    t.ai.next = () => ({ ...aiExtraction(() => undefined), is_singing_opportunity: false, relevance_reason: 'Guitar workshop, not a singing opportunity' });
    const res = await user.post('/api/submissions').field('text', 'Guitar workshop this Sunday at Kothrud, all levels welcome, fee 500');
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('not_relevant');
    expect(sub.statusDetail).toMatch(/Guitar/);
  });

  it('never fetches Instagram itself and asks for a screenshot instead', async () => {
    const calls = t.ai.calls.length;
    const res = await user.post('/api/submissions').field('url', 'https://www.instagram.com/p/XYZ987/');
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('failed');
    expect(sub.statusDetail).toMatch(/screenshot/i);
    expect(t.ai.calls.length).toBe(calls);
  });

  it('flags uncertain duplicates for review instead of merging, and admins can merge them', async () => {
    t.ai.next = () =>
      aiExtraction((e) => {
        e.title = 'Sur Sangram Marathi Gayan Spardha';
        e.location = { city: 'Nashik', state: null, country: null, venue: null, mode: 'offline' };
        e.registration.phones = ['9876543210'];
        e.final_event.date = '2027-02-14'; // conflicting date
        e.original_text = 'Sur Sangram Marathi Gayan Spardha, Nashik. Finale 14 February 2027. Call 9876543210';
      });
    const res = await user.post('/api/submissions').field('text', 'Sur Sangram Marathi Gayan Spardha, Nashik. Finale 14 February 2027. Call 9876543210');
    const sub = (await user.get(`/api/submissions/${res.body.id}`)).body;
    expect(sub.status).toBe('needs_review');
    const reviews = (await admin.get('/api/admin/reviews')).body as { id: string; type: string; competitionId: string; candidateCompetitionId: string }[];
    const dup = reviews.find((r) => r.type === 'possible_duplicate')!;
    expect(dup.competitionId).toBe(sub.competitionId);

    // Hidden from the feed while under review
    const feed = (await user.get('/api/opportunities?q=Sangram')).body;
    expect(feed.items).toHaveLength(1);

    expect((await admin.post(`/api/admin/reviews/${dup.id}/resolve`).send({ action: 'merge' })).status).toBe(204);
    const merged = await t.ctx.db.query.competitions.findFirst({ where: eq(competitions.id, dup.competitionId) });
    expect(merged!.status).toBe('merged');
    expect(merged!.mergedIntoId).toBe(dup.candidateCompetitionId);
    const links = await t.ctx.db.select().from(competitionSources).where(eq(competitionSources.competitionId, dup.candidateCompetitionId));
    expect(links.length).toBe(3);
    const open = await t.ctx.db.select().from(adminReviews).where(eq(adminReviews.status, 'open'));
    expect(open.some((r) => r.id === dup.id)).toBe(false);
  });

  it('rejects files that are not images/PDFs', async () => {
    const res = await user.post('/api/submissions').attach('file', Buffer.from('#!/bin/sh\nrm -rf /\n'), 'evil.jpg');
    expect(res.status).toBe(400);
  });

  it('lets users suggest corrections that admins apply with provenance', async () => {
    const id = await seedId();
    const c = await user.post(`/api/opportunities/${id}/corrections`).send({ field: 'registrationUrl', value: 'https://example.org/genz-register', note: 'Found on organiser page' });
    expect(c.status).toBe(201);
    const review = ((await admin.get('/api/admin/reviews')).body as { id: string; type: string }[]).find((r) => r.type === 'user_correction')!;
    expect((await admin.post(`/api/admin/reviews/${review.id}/resolve`).send({ action: 'apply' })).status).toBe(204);
    const detail = (await user.get(`/api/opportunities/${id}`)).body;
    expect(detail.registration.url).toBe('https://example.org/genz-register');
    expect(detail.provenance.registrationUrl).toBe('user_corrected');
  });
});
