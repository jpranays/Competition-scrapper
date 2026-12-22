import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { formatIsoDate, todayInIndia, type DashboardStats } from '@surtaal/shared';
import { OpportunityRow } from '../components/opportunity/opportunity-card';
import { TaalStrip } from '../components/opportunity/taal-strip';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { useSession } from '../lib/auth';
import { useOpportunities, useStats } from '../lib/queries';
import { greeting } from '../lib/utils';

const STAT_LINKS: { key: keyof DashboardStats; label: string; to: string }[] = [
  { key: 'newThisWeek', label: 'new this week', to: '/discover?view=new' },
  { key: 'relevant', label: 'good matches', to: '/discover?view=relevant' },
  { key: 'closingSoon', label: 'closing in 7 days', to: '/discover?view=closing_soon&sort=deadline' },
  { key: 'upcomingAuditions', label: 'auditions ahead', to: '/tracker' },
  { key: 'saved', label: 'saved', to: '/tracker' },
  { key: 'applied', label: 'applied', to: '/tracker' },
  { key: 'totalOpportunities', label: 'open in total', to: '/discover' },
];

function StatsLedger() {
  const { data, isLoading, error, refetch } = useStats();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  return (
    <dl className="flex divide-x divide-line overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface [scrollbar-width:thin]">
      {STAT_LINKS.map((s) => (
        <Link key={s.key} to={s.to} className="group flex min-w-[108px] flex-1 flex-col-reverse gap-1 px-4 py-4 hover:bg-paper">
          <dt className="text-sm leading-tight text-muted group-hover:text-ink">{s.label}</dt>
          <dd className="numeral text-[34px] text-ink sm:text-[38px]">{isLoading ? <Skeleton className="h-9 w-10" /> : (data?.[s.key] ?? 0)}</dd>
        </Link>
      ))}
    </dl>
  );
}

function ListPanel({ title, to, query, empty }: { title: string; to: string; query: Parameters<typeof useOpportunities>[0]; empty: string }) {
  const { data, isLoading, error, refetch } = useOpportunities(query);
  return (
    <section className="rounded-[var(--radius-card)] border border-line bg-surface px-5 pt-4" aria-label={title}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link to={to} className="inline-flex items-center gap-1 text-sm text-peacock hover:underline">
          See all <ArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
      {error ? (
        <div className="py-4">
          <ErrorState error={error} onRetry={() => refetch()} />
        </div>
      ) : isLoading ? (
        <div className="space-y-3 py-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      ) : data?.items.length ? (
        <ul className="divide-y divide-line">
          {data.items.map((o) => (
            <OpportunityRow key={o.id} o={o} />
          ))}
        </ul>
      ) : (
        <p className="py-6 text-[15px] text-muted">{empty}</p>
      )}
    </section>
  );
}

export function DashboardPage() {
  const { data: session } = useSession();
  const user = session?.user;
  const strip = useOpportunities({ view: 'all', sort: 'deadline', deadlineWithinDays: 30, pageSize: 60 });
  const today = todayInIndia();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted">{formatIsoDate(today, { withWeekday: true })}</p>
        <h1 className="display mt-1 text-[34px] sm:text-[40px]">{user ? greeting(user.displayName) : 'Today'}</h1>
      </div>

      {user && !user.onboarded ? (
        <EmptyState
          title="Tell us what you sing"
          action={
            <Button asChild>
              <Link to="/settings">Set my preferences</Link>
            </Button>
          }
        >
          Add your city, singing styles and age so matches and reminders fit you. Until then you’ll see every open opportunity.
        </EmptyState>
      ) : null}

      <StatsLedger />
      {strip.data ? <TaalStrip items={strip.data.items} today={today} /> : <Skeleton className="h-40" />}

      <div className="grid gap-6 lg:grid-cols-2">
        <ListPanel title="Best matches for you" to="/discover?view=relevant" query={{ view: 'relevant', sort: 'relevance', pageSize: 6 }} empty="No strong matches yet. Broaden your preferences or check Discover." />
        <ListPanel title="Closing this week" to="/discover?view=closing_soon&sort=deadline" query={{ view: 'closing_soon', sort: 'deadline', pageSize: 6 }} empty="Nothing closes in the next 7 days." />
      </div>
      <ListPanel title="Newly discovered" to="/discover?view=new&sort=newest" query={{ view: 'new', sort: 'newest', pageSize: 5 }} empty="No new opportunities this week yet. Found one? Submit it and we’ll read it for you." />
    </div>
  );
}
