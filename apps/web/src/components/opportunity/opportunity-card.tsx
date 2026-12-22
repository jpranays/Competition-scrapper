import { Link } from 'react-router';
import { BadgeCheck } from 'lucide-react';
import { formatInrCompact, PARTICIPATION_STATUS_LABELS, SINGING_STYLE_LABELS, type OpportunityCard as Card } from '@surtaal/shared';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/feedback';
import { Countdown, MatchMeter, modeLabel, Poster, SourceLink } from './bits';
import { SaveButton } from './track-actions';

/** A poster on the wall: the print does the talking, the facts sit underneath. */
export function OpportunityCard({ o, className }: { o: Card; className?: string }) {
  const place = modeLabel(o.mode, o.city);
  return (
    <article className={cn('group relative flex flex-col', className)}>
      <div className="relative aspect-[3/4] overflow-hidden rounded-[var(--radius-print)] bg-leaf-wash shadow-[0_1px_2px_rgba(6,56,43,0.25),0_10px_22px_-14px_rgba(6,56,43,0.55)]">
        <Poster src={o.posterUrl} title={o.title} className="object-top" />
        {o.isNew ? <span className="absolute left-0 top-3 rounded-r-full bg-ink py-0.5 pl-2 pr-2.5 text-[13px] font-bold text-marigold">New</span> : null}
        <div className="absolute right-1.5 top-1.5 z-10 rounded-full bg-surface/95">
          <SaveButton id={o.id} saved={!!o.tracking?.saved} size="icon" />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 pt-3">
        <Countdown deadline={o.registrationDeadline} compact />
        <h3 className="text-[16px] font-semibold leading-[1.22] sm:text-[17px]">
          <Link to={`/opportunities/${o.id}`} className="line-clamp-3 decoration-2 underline-offset-4 after:absolute after:inset-0 group-hover:underline">
            {o.title}
          </Link>
        </h3>
        <dl className="text-sm leading-snug text-muted">
          <dt className="sr-only">Where</dt>
          <dd>{place}</dd>
          {o.totalPrizeInr ? (
            <>
              <dt className="sr-only">Prizes</dt>
              <dd className="font-medium text-ink-soft">{formatInrCompact(o.totalPrizeInr)} in prizes</dd>
            </>
          ) : null}
          {o.feeInr !== null ? (
            <>
              <dt className="sr-only">Entry fee</dt>
              <dd>{o.feeInr === 0 ? 'Free entry' : `${formatInrCompact(o.feeInr)} entry`}</dd>
            </>
          ) : null}
        </dl>
        {o.tracking && o.tracking.status !== 'none' ? <Badge tone="leaf" className="self-start">{PARTICIPATION_STATUS_LABELS[o.tracking.status]}</Badge> : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1.5">
          <MatchMeter match={o.match} />
          <span className="flex items-center gap-1 text-[13px] text-muted">
            {o.verificationStatus === 'verified' ? (
              <span className="inline-flex items-center gap-1 font-medium text-ok">
                <BadgeCheck className="size-4" aria-hidden /> Verified
              </span>
            ) : (
              <SourceLink url={o.primarySourceUrl} platform={o.primarySourcePlatform} className="relative z-10 text-[13px]" />
            )}
          </span>
        </div>
      </div>
    </article>
  );
}

/** Compact row for lists. Names wrap instead of being cut off. */
export function OpportunityRow({ o, className }: { o: Card; className?: string }) {
  return (
    <li className={cn('group relative flex items-center gap-3.5 py-3.5 sm:gap-4', className)}>
      <div className="h-[76px] w-[57px] shrink-0 overflow-hidden rounded-[var(--radius-print)] bg-leaf-wash">
        <Poster src={o.posterUrl} title={o.title} className="object-top" />
      </div>
      <div className="min-w-0 flex-1">
        <Link to={`/opportunities/${o.id}`} className="line-clamp-2 font-semibold leading-snug decoration-2 underline-offset-4 after:absolute after:inset-0 group-hover:underline">
          {o.title}
        </Link>
        <p className="mt-0.5 line-clamp-1 text-sm text-muted">
          {[modeLabel(o.mode, o.city), o.totalPrizeInr ? `${formatInrCompact(o.totalPrizeInr)} prizes` : null, o.styles[0] && o.styles[0] !== 'other' ? SINGING_STYLE_LABELS[o.styles[0]] : null].filter(Boolean).join(', ')}
        </p>
      </div>
      <RowCountdown deadline={o.registrationDeadline} />
    </li>
  );
}

/** Number over label, so the row keeps its width for the name. */
export function RowCountdown({ deadline }: { deadline: string | null }) {
  return (
    <div className="w-[66px] shrink-0 text-right [&>span]:flex-col [&>span]:items-end [&>span]:gap-1 [&>span]:leading-tight">
      <Countdown deadline={deadline} compact />
    </div>
  );
}
