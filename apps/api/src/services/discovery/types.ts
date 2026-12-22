import type { DiscoverySourceType, SourcePlatform } from '@surtaal/shared';
import type { AppContext } from '../../context';
import type { HostThrottle } from './robots';

/** Normalised output of every adapter. */
export interface DiscoveryCandidate {
  url: string | null;
  title: string | null;
  text: string | null;
  platform: SourcePlatform;
  imageUrl?: string | null;
  publishedAt?: Date | null;
}

export interface SourceRow {
  id: string;
  key: string;
  type: DiscoverySourceType;
  name: string;
  config: Record<string, unknown>;
}

export interface DiscoveryRunContext {
  app: AppContext;
  source: SourceRow;
  /** Search queries chosen for this run (least recently used first). */
  queries: { id: string; query: string; language: string }[];
  throttle: HostThrottle;
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
  signal: AbortSignal;
}

export interface ConfigCheck {
  ok: boolean;
  reason?: string;
}

/**
 * A discovery source. `pull` adapters are polled on the discovery schedule;
 * `push` sources (Telegram bot, manual submissions) feed the pipeline directly
 * and only report their status here.
 */
export interface DiscoveryAdapter {
  type: DiscoverySourceType;
  mode: 'pull' | 'push';
  /** Does this adapter consume search queries? */
  usesQueries: boolean;
  checkConfig(app: AppContext, source: SourceRow): ConfigCheck;
  discover?(ctx: DiscoveryRunContext): Promise<DiscoveryCandidate[]>;
}
