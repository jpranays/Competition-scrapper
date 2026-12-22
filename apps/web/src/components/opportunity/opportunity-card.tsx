import { Link } from 'react-router';
import { MapPin, Trophy } from 'lucide-react';
import { formatInrCompact, PARTICIPATION_STATUS_LABELS, SINGING_STYLE_LABELS, type OpportunityCard as Card } from '@surtaal/shared';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/feedback';
import { Countdown, MatchMeter, modeLabel, Poster, SourceLink, VerificationBadge } from './bits';
import { SaveButton } from './track-actions';

/** Poster-first card for the Discover grid. */
export function OpportunityCard({ o }: { o: Card }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
      <div className="relative aspect-[4/3] overflow-hidden border-b border-line bg-paper">
        <Poster src={o.posterUrl} title={o.title} className="object-top transition-transform duration-300 group-hover:scale-[1.02]" />
        {o.isNew ? <span className="absolute left-3 top-3 rounded-full bg-marigold px-2 py-0.5 text-[13px] font-semibold text-ink">New</span> : null}
        <div className="absolute right-2 top-2 z-10">
          <div className="rounded-[var(--radius-control)] bg-surface/95">
            <SaveButton id={o.id} saved={!!o.tracking?.saved} size="icon" />
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <Countdown deadline={o.registrationDeadline} />
          <VerificationBadge status={o.verificationStatus} />
        </div>
        <div>
          <h3 className="text-[17px] font-semibold leading-snug">
            <Link to={`/opportunities/${o.id}`} className="after:absolute after:inset-0 focus-visible:outline-none">
              {o.title}
            </Link>
          </h3>
          {o.organizerName ? <p className="mt-0.5 text-sm text-muted">{o.organizerName}</p> : null}
        </div>
        <dl className="grid grid-cols-1 gap-1.5 text-sm text-ink-soft">
          <div className="flex items-center gap-1.5">
            <MapPin className="size-4 text-faint" aria-hidden />
            <dt className="sr-only">Where</dt>
            <dd>{modeLabel(o.mode, o.city)}</dd>
          </div>
          {o.totalPrizeInr ? (
            <div className="flex items-center gap-1.5">
              <Trophy className="size-4 text-faint" aria-hidden />
              <dt className="sr-only">Prizes</dt>
              <dd>{formatInrCompact(o.totalPrizeInr)} in prizes</dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-wrap gap-1.5">
          {o.styles.slice(0, 3).map((s) => (
            <Badge key={s}>{SINGING_STYLE_LABELS[s]}</Badge>
          ))}
          {o.feeInr === 0 ? <Badge tone="ok">Free entry</Badge> : o.feeInr ? <Badge>Fee {formatInrCompact(o.feeInr)}</Badge> : null}
          {o.tracking && o.tracking.status !== 'none' ? <Badge tone="peacock">{PARTICIPATION_STATUS_LABELS[o.tracking.status]}</Badge> : null}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-3">
          <MatchMeter match={o.match} />
          <SourceLink url={o.primarySourceUrl} platform={o.primarySourcePlatform} className="relative z-10" />
        </div>
      </div>
    </article>
  );
}

/** Dense row for dashboard lists. */
export function OpportunityRow({ o, className }: { o: Card; className?: string }) {
  return (
    <li className={cn('relative flex items-center gap-4 py-3', className)}>
      <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-paper">
        <Poster src={o.posterUrl} title={o.title} className="object-top [&_span]:text-[9px]" />
      </div>
      <div className="min-w-0 flex-1">
        <Link to={`/opportunities/${o.id}`} className="line-clamp-1 font-semibold after:absolute after:inset-0 hover:text-peacock">
          {o.title}
        </Link>
        <p className="line-clamp-1 text-sm text-muted">
          {[modeLabel(o.mode, o.city), o.totalPrizeInr ? `${formatInrCompact(o.totalPrizeInr)} prizes` : null, o.styles[0] ? SINGING_STYLE_LABELS[o.styles[0]] : null].filter(Boolean).join(', ')}
        </p>
      </div>
      <div className="hidden sm:block">
        <MatchMeter match={o.match} showLabel={false} />
      </div>
      <div className="w-24 shrink-0 text-right">
        <Countdown deadline={o.registrationDeadline} compact />
      </div>
    </li>
  );
}
