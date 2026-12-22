import { BadgeCheck, CircleDashed, ExternalLink, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import type { MatchResult, VerificationStatus } from '@surtaal/shared';
import { cn, deadlineInfo, PLATFORM_LABELS } from '../../lib/utils';
import { Badge } from '../ui/feedback';

/** Ink, paper and accent of each house poster. */
const PRINTS = [
  ['#cf0f59', '#ffffff', '#ffc21a'],
  ['#ffc21a', '#10261f', '#cf0f59'],
  ['#0b5b43', '#ffe08a', '#ff6fa3'],
  ['#1c3fa8', '#ffffff', '#ff8fb8'],
  ['#e4501b', '#fff3d1', '#0b3f30'],
  ['#ffc3d9', '#73093a', '#0b7a5a'],
] as const;

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7);

/** Tabla head, tanpura strings, taal beats and a sung phrase: one motif per poster. */
function Motif({ kind, color }: { kind: number; color: string }) {
  const common = { className: 'absolute inset-0 h-full w-full', viewBox: '0 0 300 400', preserveAspectRatio: 'xMidYMin slice', fill: 'none', stroke: color } as const;
  if (kind === 0)
    return (
      <svg {...common}>
        <circle cx="222" cy="92" r="46" fill={color} stroke="none" />
        {[74, 102, 130].map((r) => <circle key={r} cx="222" cy="92" r={r} strokeWidth="9" />)}
      </svg>
    );
  if (kind === 1)
    return (
      <svg {...common}>
        {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${-60 + i * 30} -10 C ${70 + i * 30} 110, ${20 + i * 30} 220, ${190 + i * 30} 410`} strokeWidth={i % 2 ? 4 : 11} strokeLinecap="round" />)}
      </svg>
    );
  if (kind === 2)
    return (
      <svg {...common} stroke="none" fill={color}>
        {Array.from({ length: 24 }, (_, i) => <circle key={i} cx={34 + (i % 6) * 47} cy={34 + Math.floor(i / 6) * 42} r={i % 5 === 0 ? 18 : 7} />)}
      </svg>
    );
  return (
    <svg {...common}>
      <path d="M-10 120 C 30 20, 70 20, 100 110 S 170 200, 205 95 S 280 10, 320 90" strokeWidth="24" strokeLinecap="round" />
      <path d="M-10 170 C 30 70, 70 70, 100 160 S 170 250, 205 145 S 280 60, 320 140" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

/** The contest's own poster, or a house-designed one when none was captured. */
export function Poster({ src, title, foot, className }: { src: string | null; title: string; foot?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const [wide, setWide] = useState(false);
  if (src && !failed) {
    // Square and landscape artwork is shown whole, over a blurred copy of itself, instead of losing its sides.
    return (
      <div className="relative h-full w-full overflow-hidden">
        {wide ? <img src={src} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-125 object-cover blur-xl brightness-75" /> : null}
        <img
          src={src}
          alt={`Poster: ${title}`}
          loading="lazy"
          decoding="async"
          onLoad={(e) => setWide(e.currentTarget.naturalWidth > e.currentTarget.naturalHeight * 0.92)}
          onError={() => setFailed(true)}
          className={cn('relative h-full w-full', className, wide ? 'object-contain object-center' : 'object-cover')}
        />
      </div>
    );
  }
  const h = hash(title);
  const [bg, fg, accent] = PRINTS[h % PRINTS.length]!;
  return (
    <div aria-hidden className={cn('print relative h-full w-full overflow-hidden', className)} style={{ background: bg, color: fg }}>
      <Motif kind={(h >> 4) % 4} color={accent} />
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-[4cqi] p-[7cqi]" style={{ background: bg }}>
        <span className={cn('print-title line-clamp-4', /[^\u0000-\u024f\u2000-\u206f]/.test(title) && 'print-title-tall')}>{title}</span>
        {foot ? <span className="print-foot font-semibold">{foot}</span> : null}
      </div>
    </div>
  );
}

const URGENCY_STYLES = {
  closed: 'text-faint',
  today: 'text-rani',
  urgent: 'text-rani',
  soon: 'text-marigold-ink',
  open: 'text-ink',
  unknown: 'text-faint',
} as const;

/** Tall day count + short label. The core "how much time do I have" signal. */
export function Countdown({ deadline, compact }: { deadline: string | null; compact?: boolean }) {
  const info = deadlineInfo(deadline);
  if (info.days === null || info.days < 0) {
    return <span className={cn('text-sm', URGENCY_STYLES[info.urgency])}>{info.label}</span>;
  }
  return (
    <span className={cn('inline-flex items-baseline gap-1.5', URGENCY_STYLES[info.urgency])} title={info.label}>
      <span className={cn('numeral', compact ? 'text-[28px]' : 'text-[52px]')}>{info.days}</span>
      <span className="whitespace-nowrap text-sm font-semibold">{info.days === 0 ? 'closes today' : info.days === 1 ? 'day left' : 'days left'}</span>
    </span>
  );
}

export function MatchMeter({ match, showLabel = true }: { match: MatchResult | null; showLabel?: boolean }) {
  if (!match) return null;
  const tone = match.eligibility === 'ineligible' ? 'bg-faint' : match.score >= 80 ? 'bg-leaf' : match.score >= 60 ? 'bg-leaf/70' : 'bg-line-strong';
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
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={cn('inline-flex items-center gap-1 text-sm text-leaf hover:underline', className)}>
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
