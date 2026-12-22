import type { Logger } from 'pino';
import { AiProviderError, type AiPart, type AiProvider } from '../ai/provider';
import { wrapUntrusted, PROMPT_VERSION } from '../ai/prompt';
import type { OcrEngine } from '../ai/ocr';
import { extractHeuristically } from './heuristic';
import { finalizeExtraction, type FinalizedExtraction } from './finalize';

export interface ExtractionInput {
  /** Text we already have: page text, a forwarded message caption, user-pasted text. */
  text?: string | null;
  /** Where the content came from (for the model's context only). */
  sourceLabel: string;
  sourceUrl?: string | null;
  media?: { mimeType: string; data: Buffer }[];
  /** Links found on the source page. */
  knownUrls?: string[];
  referenceDate: string;
}

export interface ExtractionOutcome {
  result: FinalizedExtraction;
  provider: string;
  model: string | null;
  promptVersion: string;
  inputKind: 'image' | 'text' | 'pdf' | 'video' | 'mixed';
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  rawOutput: unknown;
  error?: string;
  ocrText?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class ExtractionService {
  constructor(
    private readonly deps: { ai: AiProvider | null; ocr: (() => Promise<OcrEngine | null>) | null; logger: Logger },
  ) {}

  get aiAvailable() {
    return this.deps.ai !== null;
  }

  async extract(input: ExtractionInput): Promise<ExtractionOutcome> {
    const media = (input.media ?? []).slice(0, 4);
    const inputKind = classify(input.text, media);
    const knownUrls = [...(input.knownUrls ?? []), ...(input.sourceUrl ? [input.sourceUrl] : [])];
    const started = Date.now();
    let aiError: string | undefined;

    if (this.deps.ai) {
      const parts: AiPart[] = [];
      if (input.text?.trim()) parts.push({ kind: 'text', text: wrapUntrusted(input.sourceLabel, input.text) });
      else parts.push({ kind: 'text', text: wrapUntrusted(input.sourceLabel, '(no accompanying text — see attached media)') });
      for (const m of media) parts.push({ kind: 'media', mimeType: m.mimeType, data: m.data });
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const res = await this.deps.ai.extract({ parts, referenceDate: input.referenceDate });
          const result = finalizeExtraction(res.raw, { sourceText: input.text, knownUrls, referenceDate: input.referenceDate });
          return {
            result,
            provider: this.deps.ai.name,
            model: res.model,
            promptVersion: PROMPT_VERSION,
            inputKind,
            durationMs: res.durationMs,
            inputTokens: res.inputTokens,
            outputTokens: res.outputTokens,
            rawOutput: res.raw,
          };
        } catch (err) {
          aiError = err instanceof Error ? err.message : String(err);
          const retryable = err instanceof AiProviderError ? err.retryable : false;
          this.deps.logger.warn({ err: aiError, attempt }, 'AI extraction failed');
          if (!retryable || attempt === 2) break;
          await sleep(2000 * attempt);
        }
      }
    }

    // Fallback: OCR (for images) + deterministic heuristics. Lower confidence by design.
    let ocrText = '';
    const images = media.filter((m) => m.mimeType.startsWith('image/'));
    if (images.length && this.deps.ocr) {
      try {
        const engine = await this.deps.ocr();
        if (engine) for (const img of images.slice(0, 2)) ocrText += `\n${await engine.recognize(img.data)}`;
      } catch (err) {
        this.deps.logger.warn({ err }, 'OCR failed');
      }
    }
    const corpus = [input.text ?? '', ocrText].join('\n').trim();
    const heuristic = extractHeuristically(corpus, input.referenceDate, knownUrls);
    const result = finalizeExtraction(heuristic.extraction, { sourceText: corpus, knownUrls, referenceDate: input.referenceDate });
    // Heuristic results are never presented as confident.
    result.confidence = Math.min(result.confidence, 0.55);
    result.extraction.overall_confidence = result.confidence;
    if (!corpus) result.issues.push('No text available: configure GEMINI_API_KEY (vision) or enable OCR to read posters');
    return {
      result,
      provider: ocrText ? 'ocr+heuristic' : 'heuristic',
      model: null,
      promptVersion: PROMPT_VERSION,
      inputKind,
      durationMs: Date.now() - started,
      rawOutput: heuristic.extraction,
      error: aiError,
      ocrText: ocrText || undefined,
    };
  }

  async embed(text: string): Promise<number[] | null> {
    if (!this.deps.ai?.embed) return null;
    try {
      return await this.deps.ai.embed(text);
    } catch (err) {
      this.deps.logger.warn({ err }, 'embedding failed');
      return null;
    }
  }
}

function classify(text: string | null | undefined, media: { mimeType: string }[]): ExtractionOutcome['inputKind'] {
  const kinds = new Set(media.map((m) => (m.mimeType === 'application/pdf' ? 'pdf' : m.mimeType.startsWith('video/') ? 'video' : 'image')));
  if (kinds.size === 0) return 'text';
  if (kinds.size > 1 || (text && text.trim().length > 200)) return 'mixed';
  return [...kinds][0] as 'image' | 'pdf' | 'video';
}
