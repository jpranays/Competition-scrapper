import { ApiError, GoogleGenAI, type Part } from '@google/genai';
import { extractionSchema } from '@surtaal/shared';
import { z } from 'zod';
import { AiProviderError, type AiExtractRequest, type AiExtractResponse, type AiProvider } from './provider';
import { extractionSystemInstruction } from './prompt';

/** JSON schema for Gemini structured output. Regex patterns are stripped (zod emits huge date regexes). */
export function geminiResponseSchema(): Record<string, unknown> {
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        if (k === 'pattern' || k === '$schema' || k === 'additionalProperties') continue;
        out[k] = strip(v);
      }
      return out;
    }
    return node;
  };
  return strip(z.toJSONSchema(extractionSchema)) as Record<string, unknown>;
}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  embeddingModel: string;
  timeoutMs: number;
}

export class GeminiProvider implements AiProvider {
  readonly name = 'gemini';
  readonly model: string;
  private readonly client: GoogleGenAI;
  private readonly schema = geminiResponseSchema();
  private schemaSupported = true;

  constructor(private readonly opts: GeminiOptions) {
    this.model = opts.model;
    this.client = new GoogleGenAI({ apiKey: opts.apiKey, httpOptions: { timeout: opts.timeoutMs } });
  }

  async extract(req: AiExtractRequest): Promise<AiExtractResponse> {
    const parts: Part[] = req.parts.map((p) =>
      p.kind === 'text' ? { text: p.text } : { inlineData: { mimeType: p.mimeType, data: p.data.toString('base64') } },
    );
    parts.unshift({ text: 'Extract the singing opportunity described in the following content into the JSON schema.' });
    const started = Date.now();
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: extractionSystemInstruction(req.referenceDate),
          responseMimeType: 'application/json',
          ...(this.schemaSupported ? { responseJsonSchema: this.schema } : {}),
          temperature: 0.1,
          abortSignal: req.signal,
        },
      });
      const text = response.text ?? '';
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        // Some models wrap JSON in fences when schema enforcement is unavailable.
        const m = /\{[\s\S]*\}/.exec(text);
        if (!m) throw new AiProviderError('Model returned non-JSON output', true);
        raw = JSON.parse(m[0]);
      }
      return {
        raw,
        model: this.model,
        durationMs: Date.now() - started,
        inputTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
      };
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      if (err instanceof ApiError) {
        // If the deployed model rejects the JSON schema, fall back to prompt-only JSON once.
        if (err.status === 400 && this.schemaSupported && /schema/i.test(err.message)) {
          this.schemaSupported = false;
          return this.extract(req);
        }
        const retryable = err.status === 429 || err.status >= 500;
        throw new AiProviderError(`Gemini API error ${err.status}: ${err.message.slice(0, 300)}`, retryable, err.status);
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new AiProviderError(`Gemini request failed: ${message.slice(0, 300)}`, true);
    }
  }

  async embed(text: string): Promise<number[]> {
    try {
      const res = await this.client.models.embedContent({
        model: this.opts.embeddingModel,
        contents: text.slice(0, 8000),
        config: { taskType: 'SEMANTIC_SIMILARITY', outputDimensionality: 256 },
      });
      const values = res.embeddings?.[0]?.values;
      if (!values?.length) throw new AiProviderError('Empty embedding', true);
      return values;
    } catch (err) {
      if (err instanceof AiProviderError) throw err;
      const status = err instanceof ApiError ? err.status : undefined;
      throw new AiProviderError(`Gemini embedding failed: ${err instanceof Error ? err.message : String(err)}`, status === 429 || (status ?? 500) >= 500, status);
    }
  }
}
