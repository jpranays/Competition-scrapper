import type { Logger } from 'pino';

/**
 * Optional OCR fallback (tesseract.js). Used when no multimodal AI provider is
 * configured or the AI call fails, so posters still yield text for the heuristic
 * extractor. Language data is downloaded once by tesseract.js and cached.
 */
export interface OcrEngine {
  recognize(image: Buffer): Promise<string>;
  close(): Promise<void>;
}

export async function createOcrEngine(langs: string, logger: Logger): Promise<OcrEngine> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(langs.split('+'), 1, {
    logger: () => undefined,
    errorHandler: (e: unknown) => logger.warn({ err: e }, 'tesseract worker error'),
  });
  let queue: Promise<unknown> = Promise.resolve();
  return {
    // tesseract workers process one job at a time; serialise calls.
    recognize(image: Buffer) {
      const run = queue.then(async () => (await worker.recognize(image)).data.text ?? '');
      queue = run.catch(() => undefined);
      return run;
    },
    close: async () => {
      await worker.terminate();
    },
  };
}
