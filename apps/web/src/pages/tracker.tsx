import { Link } from 'react-router';
import { formatIsoDate, type OpportunityCard, type ParticipationStatus } from '@surtaal/shared';
import { PageHeader } from '../components/layout/app-shell';
import { modeLabel, Poster } from '../components/opportunity/bits';
import { RowCountdown } from '../components/opportunity/opportunity-card';
import { SaveButton, StatusSelect } from '../components/opportunity/track-actions';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { useOpportunities } from '../lib/queries';

const GROUPS: { title: string; statuses: ParticipationStatus[]; hint: string }[] = [
  { title: 'Saved & interested', statuses: ['none', 'interested'], hint: 'Deadline reminders are on for these.' },
  { title: 'Applied', statuses: ['applied'], hint: 'You’ll get a reminder on audition days.' },
  { title: 'Auditions & shortlists', statuses: ['audition_scheduled', 'shortlisted'], hint: '' },
  { title: 'Results', statuses: ['won', 'rejected', 'withdrawn'], hint: '' },
];

function TrackerRow({ o }: { o: OpportunityCard }) {
  return (
    <li className="grid grid-cols-[72px_1fr_66px] items-start gap-x-4 gap-y-3 py-5 sm:grid-cols-[84px_1fr_auto_auto] sm:items-center">
      <Link to={`/opportunities/${o.id}`} tabIndex={-1} aria-hidden className="block aspect-[3/4] overflow-hidden rounded-[var(--radius-print)] bg-leaf-wash">
        <Poster src={o.posterUrl} title={o.title} className="object-top" />
      </Link>
      <div className="min-w-0">
        <Link to={`/opportunities/${o.id}`} className="line-clamp-3 text-[17px] font-semibold leading-snug decoration-2 underline-offset-4 hover:underline">
          {o.title}
        </Link>
        <p className="mt-1 text-sm text-muted">{o.finaleDate ? `Finale ${formatIsoDate(o.finaleDate)}` : modeLabel(o.mode, o.city)}</p>
      </div>
      <RowCountdown deadline={o.registrationDeadline} />
      <div className="col-span-3 flex items-center gap-2 sm:col-span-1">
        <StatusSelect id={o.id} status={o.tracking?.status ?? 'none'} className="min-w-0 flex-1 sm:w-48 sm:flex-none" />
        <SaveButton id={o.id} saved={!!o.tracking?.saved} size="icon" />
      </div>
    </li>
  );
}

export function TrackerPage() {
  const { data, isLoading, error, refetch } = useOpportunities({ view: 'tracking', sort: 'deadline', includeClosed: true, pageSize: 60 });
  return (
    <div>
      <PageHeader title="Tracker" description="Everything you’ve saved or entered, from first look to results." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-64" />
      ) : !data?.items.length ? (
        <EmptyState
          title="Nothing tracked yet"
          action={
            <Button asChild>
              <Link to="/discover?view=relevant">Browse your matches</Link>
            </Button>
          }
        >
          Save an opportunity or mark it as interested to track it here and get reminders before registration closes.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-10">
          {GROUPS.map((g) => {
            const items = data.items.filter((o) => g.statuses.includes(o.tracking?.status ?? 'none'));
            if (!items.length) return null;
            return (
              <section key={g.title} aria-label={g.title}>
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="display text-[24px] sm:text-[30px]">
                    {g.title} <span className="numeral ml-1 text-rani">{items.length}</span>
                  </h2>
                  {g.hint ? <p className="hidden text-sm text-muted sm:block">{g.hint}</p> : null}
                </div>
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {items.map((o) => (
                    <TrackerRow key={o.id} o={o} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
