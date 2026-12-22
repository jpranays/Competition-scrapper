import { Link, useParams } from 'react-router';
import { ArrowLeft, ExternalLink, Phone } from 'lucide-react';
import { formatInr, formatIsoDate, SINGING_STYLE_LABELS } from '@surtaal/shared';
import { Countdown, MatchMeter, modeLabel, Poster, VerificationBadge } from '../components/opportunity/bits';
import { Contacts, CorrectionDialog, ExtractionInfo, FactList, MatchReasons, money, NotesPanel, Schedule, Section, SourcesList } from '../components/opportunity/detail-sections';
import { HideButton, SaveButton, ShareButton, StatusSelect } from '../components/opportunity/track-actions';
import { Button } from '../components/ui/button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { ApiError } from '../lib/api';
import { useOpportunity } from '../lib/queries';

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

  const eligibility = o.eligibility;
  const ageText =
    eligibility.minAge !== null || eligibility.maxAge !== null
      ? eligibility.minAge !== null && eligibility.maxAge !== null
        ? `${eligibility.minAge}–${eligibility.maxAge} years`
        : eligibility.minAge !== null
          ? `${eligibility.minAge}+ years`
          : `Up to ${eligibility.maxAge} years`
      : null;

  return (
    <article>
      <Link to="/discover" className="mb-5 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Discover
      </Link>

      {o.status === 'under_review' ? (
        <p className="mb-5 rounded-[var(--radius-control)] bg-marigold-wash px-4 py-3 text-[15px] text-marigold-ink">
          This listing is waiting for an admin to check whether it duplicates another one.
        </p>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,340px)_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface">
            {o.posterUrl ? (
              <a href={o.posterUrl} target="_blank" rel="noreferrer" title="Open full poster">
                <Poster src={o.posterUrl} title={o.title} className="max-h-[520px] object-contain" />
              </a>
            ) : (
              <div className="aspect-[3/4]">
                <Poster src={null} title={o.title} />
              </div>
            )}
          </div>
          {!o.posterUrl ? <p className="mt-2 text-sm text-muted">No poster yet. Submit one to attach it here.</p> : null}
        </aside>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge status={o.verificationStatus} />
            {o.isNew ? <Badge tone="marigold">New</Badge> : null}
            {o.status === 'expired' ? <Badge tone="danger">Finished</Badge> : null}
            {o.styles.map((s) => (
              <Badge key={s}>{SINGING_STYLE_LABELS[s]}</Badge>
            ))}
          </div>
          <h1 className="display mt-3 text-[32px] sm:text-[40px]">{o.title}</h1>
          <p className="mt-2 text-[17px] text-muted">{[o.organizerName, modeLabel(o.mode, o.city)].filter(Boolean).join(' — ')}</p>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-6 rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <div>
              <p className="mb-1 text-sm text-muted">{o.registrationDeadline ? `Registration deadline ${formatIsoDate(o.registrationDeadline, { withWeekday: true })}` : 'Registration'}</p>
              <Countdown deadline={o.registrationDeadline} />
            </div>
            {o.totalPrizeInr ? (
              <div>
                <p className="mb-1 text-sm text-muted">Prize pool</p>
                <p className="numeral text-[34px]">{formatInr(o.totalPrizeInr)}</p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {o.registration.url ? (
                <Button asChild size="lg">
                  <a href={o.registration.url} target="_blank" rel="noopener noreferrer nofollow">
                    Register <ExternalLink aria-hidden />
                  </a>
                </Button>
              ) : o.registration.phones[0] ? (
                <Button asChild size="lg">
                  <a href={`tel:+91${o.registration.phones[0]}`}>
                    <Phone aria-hidden /> Call to register
                  </a>
                </Button>
              ) : null}
            </div>
          </div>
          {!o.registration.url ? <p className="mt-2 text-sm text-muted">No registration link was published. Use the contacts below, and check the original source.</p> : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <SaveButton id={o.id} saved={!!o.tracking?.saved} />
            <StatusSelect id={o.id} status={o.tracking?.status ?? 'none'} />
            <ShareButton title={o.title} path={`/opportunities/${o.id}`} />
            <HideButton id={o.id} hidden={!!o.tracking?.hidden} />
          </div>

          <div className="mt-8 flex flex-col gap-8">
            {o.match ? (
              <Section title="Why this matches you">
                <div className="mb-3">
                  <MatchMeter match={o.match} />
                </div>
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
                  ['Link', o.registration.url ? <a href={o.registration.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-peacock hover:underline">{o.registration.url}</a> : null, 'registrationUrl'],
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
