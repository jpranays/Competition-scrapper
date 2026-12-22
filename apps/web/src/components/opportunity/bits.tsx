import { BadgeCheck, CircleDashed, ExternalLink, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { MatchResult, VerificationStatus } from '@surtaal/shared';
import { cn, deadlineInfo, PLATFORM_LABELS } from '../../lib/utils';
import { Badge } from '../ui/feedback';

/** Poster image with a typographic fallback when no poster was captured. */
export function Poster({ src, title, className }: { src: string | null; title: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (src && !failed) {
    return <img src={src} alt={`Poster: ${title}`} loading="lazy" onError={() => setFailed(true)} className={cn('h-full w-full object-cover', className)} />;
  }
  const words = title.split(/\s+/).filter((w) => w.length > 2).slice(0, 3);
  return (
    <div aria-hidden className={cn('relative flex h-full w-full flex-col justify-end overflow-hidden bg-ink p-3 text-white', className)}>
      <svg className="absolute -right-6 top-4 h-24 w-40 text-marigold/80" viewBox="0 0 160 60" fill="none">
        <path d="M0 40c20-30 40-30 60 0s40 30 60 0 30-20 40-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="display text-[22px] leading-tight">{words.join(' ') || 'Opportunity'}</span>
    </div>
  );
}

const URGENCY_STYLES = {
  closed: 'text-faint',
  today: 'text-danger',
  urgent: 'text-danger',
  soon: 'text-marigold-ink',
  open: 'text-ink',
  unknown: 'text-faint',
} as const;

/** Big condensed day count + short label. The core "how much time do I have" signal. */
export function Countdown({ deadline, compact }: { deadline: string | null; compact?: boolean }) {
  const info = deadlineInfo(deadline);
  if (info.days === null || info.days < 0) {
    return <span className={cn('text-sm', URGENCY_STYLES[info.urgency])}>{info.label}</span>;
  }
  return (
    <span className={cn('inline-flex items-baseline gap-1.5', URGENCY_STYLES[info.urgency])} title={info.label}>
      <span className={cn('numeral', compact ? 'text-2xl' : 'text-[34px]')}>{info.days}</span>
      <span className="text-sm font-medium">{info.days === 0 ? 'closes today' : info.days === 1 ? 'day left' : 'days left'}</span>
    </span>
  );
}

export function MatchMeter({ match, showLabel = true }: { match: MatchResult | null; showLabel?: boolean }) {
  if (!match) return null;
  const tone = match.eligibility === 'ineligible' ? 'bg-faint' : match.score >= 80 ? 'bg-peacock' : match.score >= 60 ? 'bg-peacock/70' : 'bg-line-strong';
  return (
    <div className="flex items-center gap-2" title={`${match.label}: ${match.score}/100`}>
      <div className="h-1.5 w-14 overflow-hidden rounded-full bg-line" role="meter" aria-valuenow={match.score} aria-valuemin={0} aria-valuemax={100} aria-label="Match score">
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${match.score}%` }} />
      </div>
      {showLabel ? (
        <span className="text-sm text-muted">
          {match.eligibility === 'ineligible' ? 'Not eligible' : <><span className="font-semibold text-ink">{match.score}%</span> match</>}
        </span>
      ) : null}
    </div>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  if (status === 'verified')
    return (
      <Badge tone="ok" title="Checked against the original source by an admin">
        <BadgeCheck aria-hidden /> Verified
      </Badge>
    );
  if (status === 'needs_verification')
    return (
      <Badge tone="marigold" title="Extracted automatically — confirm details with the organiser">
        <ShieldAlert aria-hidden /> Unverified
      </Badge>
    );
  return (
    <Badge title="Not yet reviewed">
      <CircleDashed aria-hidden /> Unreviewed
    </Badge>
  );
}

export function SourceLink({ url, platform, className }: { url: string | null; platform: string | null; className?: string }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={cn('inline-flex items-center gap-1 text-sm text-peacock hover:underline', className)}>
      {PLATFORM_LABELS[platform ?? 'other'] ?? 'Source'}
      <ExternalLink className="size-3.5" aria-hidden />
      <span className="sr-only">(opens original source)</span>
    </a>
  );
}

export function modeLabel(mode: string | null, city: string | null) {
  if (mode === 'online') return 'Online';
  if (mode === 'hybrid') return city ? `${city} + online` : 'Online + offline';
  return city ?? 'Location not stated';
}
