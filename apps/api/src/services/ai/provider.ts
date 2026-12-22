/** Provider-agnostic boundary for multimodal extraction and embeddings. */

export type AiPart = { kind: 'text'; text: string } | { kind: 'media'; mimeType: string; data: Buffer };

export interface AiExtractRequest {
  parts: AiPart[];
  /** Today's date in India; used only to resolve years missing from posters. */
  referenceDate: string;
  signal?: AbortSignal;
}

export interface AiExtractResponse {
  raw: unknown;
  model: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  extract(req: AiExtractRequest): Promise<AiExtractResponse>;
  /** Text embedding for semantic duplicate detection. Optional. */
  embed?(text: string): Promise<number[]>;
}

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}
