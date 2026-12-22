import fs from 'node:fs';
import path from 'node:path';
import { todayInIndia } from '@surtaal/shared';
import { loadEnv } from '../config/env';
import { createLogger } from '../lib/logger';
import { sniffMime } from '../lib/images';
import { GeminiProvider } from '../services/ai/gemini';
import { createOcrEngine } from '../services/ai/ocr';
import { ExtractionService } from '../services/extraction/extraction-service';

/**
 * Try the extraction engine on a local poster/PDF/text file without touching the database:
 *   npm run extract -w apps/api -- ./poster.jpg
 */
async function main() {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: npm run extract -- <poster.jpg|announcement.pdf|text.txt>');
  const env = loadEnv({ ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://unused' });
  const logger = createLogger('warn', false);
  const ai = env.GEMINI_API_KEY ? new GeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, embeddingModel: env.GEMINI_EMBEDDING_MODEL, timeoutMs: env.AI_TIMEOUT_MS }) : null;
  const ocr = env.OCR_ENABLED ? () => createOcrEngine(env.OCR_LANGS, logger) : null;
  const svc = new ExtractionService({ ai, ocr, logger });
  const buf = fs.readFileSync(file);
  const mime = sniffMime(buf);
  const out = await svc.extract({
    text: mime ? null : buf.toString('utf8'),
    media: mime ? [{ mimeType: mime, data: buf }] : [],
    sourceLabel: path.basename(file),
    referenceDate: todayInIndia(),
  });
  console.log(JSON.stringify({ provider: out.provider, model: out.model, confidence: out.result.confidence, issues: out.result.issues, provenance: out.result.provenance, extraction: { ...out.result.extraction, original_text: out.result.extraction.original_text?.slice(0, 400) } }, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
