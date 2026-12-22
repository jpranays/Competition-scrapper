import { Link, useParams } from 'react-router';
import { ArrowLeft, ExternalLink, Phone } from 'lucide-react';
import { daysUntil, formatInr, formatIsoDate, SINGING_STYLE_LABELS, todayInIndia, type OpportunityDetail } from '@surtaal/shared';
import { modeLabel, Poster, VerificationBadge } from '../components/opportunity/bits';
import { Contacts, CorrectionDialog, ExtractionInfo, FactList, MatchReasons, money, NotesPanel, Schedule, Section, SourcesList } from '../components/opportunity/detail-sections';
import { HideButton, SaveButton, ShareButton, StatusSelect } from '../components/opportunity/track-actions';
import { Button } from '../components/ui/button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { ApiError } from '../lib/api';
import { useOpportunity } from '../lib/queries';
import { cn } from '../lib/utils';

function PosterFrame({ o }: { o: OpportunityDetail }) {
  const frame = 'block aspect-[3/4] overflow-hidden rounded-[var(--radius-print)] shadow-[0_18px_30px_-12px_rgba(0,0,0,0.6)] lg:row-span-2';
  const poster = <Poster src={o.posterUrl} title={o.title} foot={modeLabel(o.mode, o.city)} className="object-top" />;
  return o.posterUrl ? (
    <a href={o.posterUrl} target="_blank" rel="noreferrer" aria-label="Open full poster" className={frame}>
      {poster}
    </a>
  ) : (
    <div className={frame}>{poster}</div>
  );
}

export function OpportunityPage() {
  const { id = '' } = useParams();
  const { data: o, isLoading, error, refetch } = useOpportunity(id);

  if (isLoading) return <Skeleton className="h-[70vh]" />;
  if (error instanceof ApiError && error.status === 404)
    return (
      <EmptyState title="This opportunity isn’t available" action={<Button asChild variant="secondary"><Link to="/discover">Back to Discover</Link></Button>}>
        It may have been removed, merged into another listing, or the link is wrong.
      </EmptyState>
    );
  if (error || !o) return <ErrorState error={error} onRetry={() => refetch()} />;

  const left = o.registrationDeadline ? daysUntil(o.registrationDeadline, todayInIndia()) : null;
  const eligibility = o.eligibility;
  const ageText =
    eligibility.minAge !== null || eligibility.maxAge !== null
      ? eligibility.minAge !== null && eligibility.maxAge !== null
        ? `${eligibility.minAge}–${eligibility.maxAge} years`
        : eligibility.minAge !== null
          ? `${eligibility.minAge}+ years`
          : `Up to ${eligibility.maxAge} years`
      : null;

  const phone = o.registration.phones[0];
  const enter = o.registration.url ? (
    <a href={o.registration.url} target="_blank" rel="noopener noreferrer nofollow">
      Register <ExternalLink aria-hidden />
    </a>
  ) : phone ? (
    <a href={`tel:+91${phone}`}>
      <Phone aria-hidden /> Call to register
    </a>
  ) : null;

  return (
    <article>
      {o.status === 'under_review' ? (
        <p className="mb-5 rounded-[var(--radius-control)] bg-marigold-wash px-4 py-3 text-[15px] text-marigold-ink">
          This listing is waiting for an admin to check whether it duplicates another one.
        </p>
      ) : null}

      <header className="-mx-4 -mt-5 bg-stage px-5 pb-7 pt-4 text-white sm:-mx-6 sm:px-8 lg:mx-0 lg:mt-0 lg:rounded-[22px] lg:px-10 lg:pb-10 lg:pt-7">
        <Link to="/discover" className="-ml-1 inline-flex h-10 items-center gap-1.5 pr-3 text-[15px] text-stage-soft hover:text-white">
          <ArrowLeft className="size-5" aria-hidden /> Discover
        </Link>
        <div className="mt-2 grid grid-cols-[1fr_118px] items-end gap-x-5 gap-y-5 sm:grid-cols-[1fr_190px] lg:grid-cols-[1fr_290px] lg:gap-x-12">
          <div className="self-end lg:self-start">
            {left !== null && left >= 0 ? (
              <p className="flex items-end gap-3 lg:gap-5">
                <span className={cn('numeral text-[clamp(96px,28vw,124px)] lg:text-[170px]', left <= 3 ? 'text-rani-bright' : 'text-marigold')}>{left}</span>
                <span className="pb-1 text-[18px] font-semibold leading-[1.15] lg:pb-3 lg:text-[24px]">{left === 0 ? <>closes<br />today</> : <>{left === 1 ? 'day' : 'days'} left<br />to enter</>}</span>
              </p>
            ) : (
              <p className="text-[18px] font-semibold text-stage-soft lg:text-[22px]">{o.registrationDeadline ? 'Registration closed' : 'Deadline not stated'}</p>
            )}
          </div>
          <PosterFrame o={o} />
          <div className="col-span-2 lg:col-span-1 lg:self-end">
            <h1 className="display text-[31px] sm:text-[40px] lg:text-[48px]">{o.title}</h1>
            <p className="mt-2.5 text-[17px] text-stage-soft">{[o.organizerName, modeLabel(o.mode, o.city)].filter(Boolean).join(', ')}</p>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-stage-line pt-5 sm:flex sm:flex-wrap sm:gap-x-12">
          {o.registrationDeadline ? (
            <div className="col-span-2">
              <dt className="sr-only">Deadline</dt>
              <dd className="text-[16px]">{`Registration deadline ${formatIsoDate(o.registrationDeadline, { withWeekday: true })}`}</dd>
            </div>
          ) : null}
          {o.totalPrizeInr ? (
            <div>
              <dt className="text-sm text-stage-soft">Prize pool</dt>
              <dd className="numeral mt-1.5 text-[34px]">{formatInr(o.totalPrizeInr)}</dd>
            </div>
          ) : null}
          {o.registration.feeInr !== null ? (
            <div>
              <dt className="text-sm text-stage-soft">Entry fee</dt>
              <dd className="numeral mt-1.5 text-[34px]">{money(o.registration.feeInr)}</dd>
            </div>
          ) : null}
          {o.match ? (
            <div>
              <dt className="text-sm text-stage-soft">{o.match.eligibility === 'ineligible' ? 'Not eligible' : 'Match'}</dt>
              <dd className="numeral mt-1.5 text-[34px]">{o.match.score}%</dd>
            </div>
          ) : null}
        </dl>
      </header>

      {/* On a phone the main action stays under the thumb; on a wide screen it sits under the header. */}
      <div className="fixed inset-x-0 bottom-[calc(69px+env(safe-area-inset-bottom))] z-20 flex gap-2.5 border-t border-line bg-surface px-4 py-2.5 lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
        {enter ? (
          <Button asChild size="lg" className="flex-1 lg:flex-none">
            {enter}
          </Button>
        ) : null}
        <SaveButton id={o.id} saved={!!o.tracking?.saved} size="lg" className={enter ? '' : 'flex-1 lg:flex-none'} />
      </div>
      {!o.registration.url ? <p className="mt-4 text-[15px] text-muted">No registration link was published. Use the contacts below, and check the original source.</p> : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <StatusSelect id={o.id} status={o.tracking?.status ?? 'none'} className="w-full sm:w-auto" />
        <ShareButton title={o.title} path={`/opportunities/${o.id}`} />
        <HideButton id={o.id} hidden={!!o.tracking?.hidden} />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <VerificationBadge status={o.verificationStatus} />
        {o.status === 'expired' ? <Badge tone="danger">Finished</Badge> : null}
        {o.styles.map((s) => (
          <Badge key={s}>{SINGING_STYLE_LABELS[s]}</Badge>
        ))}
      </div>

      <div className="pb-20 lg:pb-0">
        <div>
          <div className="mt-9 grid gap-x-14 gap-y-9 lg:grid-cols-2">
            {o.match ? (
              <Section title="Why this matches you">
                <MatchReasons o={o} />
              </Section>
            ) : null}

            {o.description ? (
              <Section title="About">
                <p className="max-w-prose text-[16px] leading-relaxed">{o.description}</p>
              </Section>
            ) : null}

            <Section title="Schedule">
              <Schedule o={o} />
            </Section>

            <Section title="Eligibility">
              <FactList
                provenance={o.provenance}
                rows={[
                  ['Age', ageText, 'age'],
                  ['Gender', eligibility.genderRestriction ? `${eligibility.genderRestriction} singers only` : null],
                  ['Students / professionals', eligibility.studentStatus?.replace('_', ' ') ?? null],
                  ['Entries', eligibility.participationTypes.length ? eligibility.participationTypes.join(', ') : null],
                  ['Experience', eligibility.experienceRequirement],
                  ['Other conditions', eligibility.otherRestrictions.length ? eligibility.otherRestrictions.join('; ') : null],
                ]}
              />
              <p className="mt-3 text-sm text-muted">Anything marked “Not stated” wasn’t on the announcement — confirm with the organiser.</p>
            </Section>

            <Section title="Registration">
              <FactList
                provenance={o.provenance}
                rows={[
                  ['Opens', o.registration.opensOn ? formatIsoDate(o.registration.opensOn) : null, 'registrationOpensOn'],
                  ['Deadline', o.registration.deadline ? formatIsoDate(o.registration.deadline, { withWeekday: true }) : null, 'registrationDeadline'],
                  ['Entry fee', money(o.registration.feeInr) ?? o.registration.feeText, 'feeInr'],
                  ['Link', o.registration.url ? <a href={o.registration.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-leaf hover:underline">{o.registration.url}</a> : null, 'registrationUrl'],
                  ['Contact', <Contacts key="c" o={o} />],
                  ['How to apply', o.registration.instructions],
                ]}
              />
            </Section>

            <Section title="Finale & prizes">
              <FactList
                provenance={o.provenance}
                rows={[
                  ['Finale', o.finaleDate ? formatIsoDate(o.finaleDate, { withWeekday: true }) : null, 'finaleDate'],
                  ['Venue', o.finaleVenue ?? o.venue, 'venue'],
                  ['Prizes', o.totalPrizeInr ? formatInr(o.totalPrizeInr) : o.prizeText, 'totalPrizeInr'],
                  ['Certificates', o.certificates === null ? null : o.certificates ? 'Yes' : 'No'],
                  ['Other benefits', o.benefits.length ? o.benefits.join('; ') : null],
                ]}
              />
            </Section>

            {o.tracking ? (
              <Section title="My notes & reminder">
                <NotesPanel o={o} />
              </Section>
            ) : null}

            <Section title={`Sources (${o.sources.length})`}>
              <SourcesList o={o} />
            </Section>

            <Section title="How this was read">
              <ExtractionInfo o={o} />
              <div className="mt-3">
                <CorrectionDialog id={o.id} />
              </div>
            </Section>
          </div>
        </div>
      </div>
    </article>
  );
}
