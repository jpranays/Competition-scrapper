import { Link } from 'react-router';
import { formatIsoDate, type OpportunityCard, type ParticipationStatus } from '@surtaal/shared';
import { PageHeader } from '../components/layout/app-shell';
import { Countdown, Poster } from '../components/opportunity/bits';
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
    <li className="flex flex-wrap items-center gap-4 py-3 sm:flex-nowrap">
      <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md border border-line">
        <Poster src={o.posterUrl} title={o.title} className="object-top [&_span]:text-[9px]" />
      </div>
      <div className="min-w-0 flex-1">
        <Link to={`/opportunities/${o.id}`} className="line-clamp-1 font-semibold hover:text-peacock">
          {o.title}
        </Link>
        <p className="text-sm text-muted">{o.finaleDate ? `Finale ${formatIsoDate(o.finaleDate)}` : (o.city ?? 'Online')}</p>
      </div>
      <div className="w-28 shrink-0">
        <Countdown deadline={o.registrationDeadline} compact />
      </div>
      <StatusSelect id={o.id} status={o.tracking?.status ?? 'none'} />
      <SaveButton id={o.id} saved={!!o.tracking?.saved} size="icon" />
    </li>
  );
}

export function TrackerPage() {
  const { data, isLoading, error, refetch } = useOpportunities({ view: 'tracking', sort: 'deadline', includeClosed: true, pageSize: 60 });
  return (
    <div>
      <PageHeader title="My tracker" description="Everything you’ve saved or entered, from first look to results." />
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
        <div className="flex flex-col gap-6">
          {GROUPS.map((g) => {
            const items = data.items.filter((o) => g.statuses.includes(o.tracking?.status ?? 'none'));
            if (!items.length) return null;
            return (
              <section key={g.title} className="rounded-[var(--radius-card)] border border-line bg-surface px-5 pt-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-lg font-semibold">
                    {g.title} <span className="numeral ml-1 text-xl text-faint">{items.length}</span>
                  </h2>
                  {g.hint ? <p className="hidden text-sm text-muted sm:block">{g.hint}</p> : null}
                </div>
                <ul className="divide-y divide-line">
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
