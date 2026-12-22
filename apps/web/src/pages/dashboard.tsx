import { Link } from 'react-router';
import { ExternalLink, Phone } from 'lucide-react';
import { daysUntil, formatInrCompact, formatIsoDate, todayInIndia, type DashboardStats, type OpportunityCard as Card } from '@surtaal/shared';
import { modeLabel, Poster } from '../components/opportunity/bits';
import { OpportunityCard, OpportunityRow } from '../components/opportunity/opportunity-card';
import { TaalStrip } from '../components/opportunity/taal-strip';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { useSession } from '../lib/auth';
import { useOpportunities, useOpportunity, useStats } from '../lib/queries';
import { cn, greeting } from '../lib/utils';

/** The one to act on: the soonest deadline among good, eligible matches not yet entered. */
function pickNext(items: Card[]): Card | null {
  const open = items.filter((o) => o.registrationDeadline && o.match?.eligibility !== 'ineligible' && ['none', 'interested'].includes(o.tracking?.status ?? 'none'));
  return open.find((o) => (o.match?.score ?? 0) >= 60) ?? open[0] ?? null;
}

function NextUp({ o, today }: { o: Card; today: string }) {
  const { data: detail } = useOpportunity(o.id);
  const days = daysUntil(o.registrationDeadline!, today);
  const register = detail?.registration.url;
  const phone = detail?.registration.phones[0];
  const facts = [modeLabel(o.mode, o.city), o.totalPrizeInr ? `${formatInrCompact(o.totalPrizeInr)} in prizes` : null, o.feeInr === 0 ? 'Free entry' : null, o.match ? `${o.match.score}% match` : null].filter(Boolean);
  return (
    <div className="grid grid-cols-[1fr_auto] gap-x-5 gap-y-5 lg:grid-cols-[1fr_250px] lg:gap-x-12">
      <p className="flex items-end gap-3 self-end lg:gap-5">
        <span className={cn('numeral text-[clamp(104px,30vw,132px)] lg:text-[190px]', days <= 3 ? 'text-rani-bright' : 'text-marigold')}>{days}</span>
        <span className="pb-1 text-[19px] font-semibold leading-[1.15] lg:pb-3 lg:text-[26px]">
          {days === 0 ? (
            <>closes<br />today</>
          ) : (
            <>{days === 1 ? 'day' : 'days'} left<br />to enter</>
          )}
        </span>
      </p>
      <Link to={`/opportunities/${o.id}`} tabIndex={-1} aria-hidden className="row-span-1 block aspect-[3/4] w-[116px] self-end overflow-hidden rounded-[var(--radius-print)] shadow-[0_18px_30px_-12px_rgba(0,0,0,0.6)] sm:w-[150px] lg:row-span-2 lg:w-[250px]">
        <Poster src={o.posterUrl} title={o.title} foot={modeLabel(o.mode, o.city)} className="object-top" />
      </Link>
      <div className="col-span-2 lg:col-span-1">
        <h2 className="display max-w-[22ch] text-[29px] lg:text-[44px]">
          <Link to={`/opportunities/${o.id}`} className="decoration-marigold decoration-4 underline-offset-[6px] hover:underline">
            {o.title}
          </Link>
        </h2>
        <p className="mt-2.5 text-[16px] text-stage-soft">
          Closes {formatIsoDate(o.registrationDeadline!, { withWeekday: true })}. {facts.join(', ')}.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:flex">
          {register ? (
            <Button asChild variant="stage" size="lg">
              <a href={register} target="_blank" rel="noopener noreferrer nofollow">
                Register <ExternalLink aria-hidden />
              </a>
            </Button>
          ) : phone ? (
            <Button asChild variant="stage" size="lg">
              <a href={`tel:+91${phone}`}>
                <Phone aria-hidden /> Call to enter
              </a>
            </Button>
          ) : null}
          <Button asChild variant={register || phone ? 'stage-quiet' : 'stage'} size="lg">
            <Link to={`/opportunities/${o.id}`}>See details</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

const STAT_LINKS: { key: keyof DashboardStats; label: string; to: string }[] = [
  { key: 'newThisWeek', label: 'new this week', to: '/discover?view=new&sort=newest' },
  { key: 'closingSoon', label: 'closing in 7 days', to: '/discover?view=closing_soon&sort=deadline' },
  { key: 'saved', label: 'saved', to: '/tracker' },
  { key: 'applied', label: 'applied', to: '/tracker' },
];

function Tally() {
  const { data, isLoading, error, refetch } = useStats();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  return (
    <dl className="grid grid-cols-4 gap-2 sm:gap-6">
      {STAT_LINKS.map((s) => (
        <Link key={s.key} to={s.to} className="group flex flex-col-reverse justify-end gap-1.5 border-t-[3px] border-leaf pt-3 hover:border-rani">
          <dt className="text-[13px] leading-tight text-muted group-hover:text-ink sm:text-[15px]">{s.label}</dt>
          <dd className="numeral text-[40px] sm:text-[54px]">{isLoading ? <Skeleton className="h-9 w-8" /> : (data?.[s.key] ?? 0)}</dd>
        </Link>
      ))}
    </dl>
  );
}

function Heading({ title, to }: { title: string; to: string }) {
  return (
    <div className="mb-4 flex items-baseline justify-between gap-4">
      <h2 className="display text-[24px] sm:text-[30px]">{title}</h2>
      <Link to={to} aria-label={`See all: ${title}`} className="shrink-0 py-1 text-[15px] font-semibold text-leaf underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-leaf">
        See all
      </Link>
    </div>
  );
}

function BestMatches({ except }: { except?: string }) {
  const { data, isLoading, error, refetch } = useOpportunities({ view: 'relevant', sort: 'relevance', pageSize: 9 });
  const items = data?.items.filter((o) => o.id !== except).slice(0, 8) ?? [];
  return (
    <section aria-label="Best matches for you">
      <Heading title="Best matches for you" to="/discover?view=relevant" />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="aspect-[3/4]" />)}</div>
      ) : items.length ? (
        <div className="rail relative -mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-x-6 lg:gap-y-9 lg:overflow-visible lg:px-0">
          {items.map((o) => (
            <OpportunityCard key={o.id} o={o} className="w-[min(46vw,220px)] shrink-0 snap-start lg:w-auto" />
          ))}
        </div>
      ) : (
        <EmptyState title="No strong matches yet">Add more styles or places in Settings, or look through everything in Discover.</EmptyState>
      )}
    </section>
  );
}

function ListPanel({ title, to, query, empty }: { title: string; to: string; query: Parameters<typeof useOpportunities>[0]; empty: string }) {
  const { data, isLoading, error, refetch } = useOpportunities(query);
  return (
    <section aria-label={title}>
      <Heading title={title} to={to} />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[76px]" />)}</div>
      ) : data?.items.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {data.items.map((o) => (
            <OpportunityRow key={o.id} o={o} />
          ))}
        </ul>
      ) : (
        <p className="border-y border-line py-6 text-[15px] text-muted">{empty}</p>
      )}
    </section>
  );
}

export function DashboardPage() {
  const { data: session } = useSession();
  const user = session?.user;
  const strip = useOpportunities({ view: 'all', sort: 'deadline', deadlineWithinDays: 30, pageSize: 60 });
  const today = todayInIndia();
  const next = strip.data ? pickNext(strip.data.items) : null;

  return (
    <div className="flex flex-col gap-10 lg:gap-14">
      <div className="-mx-4 -mt-5 bg-stage px-5 pb-6 pt-6 text-white sm:-mx-6 sm:px-8 lg:mx-0 lg:mt-0 lg:rounded-[22px] lg:px-10 lg:pb-8 lg:pt-8">
        <h1 className="text-[17px] text-stage-soft">
          <span className="font-semibold text-white">{user ? greeting(user.displayName) : 'Today'}.</span> {next ? 'Here’s the one to enter next.' : `It’s ${formatIsoDate(today, { withWeekday: true })}.`}
        </h1>
        <div className="mb-8 mt-4 lg:mb-10 lg:mt-2">
          {strip.error ? (
            <ErrorState error={strip.error} onRetry={() => strip.refetch()} />
          ) : !strip.data ? (
            <Skeleton className="h-72 bg-white/10" />
          ) : next ? (
            <NextUp o={next} today={today} />
          ) : (
            <p className="display max-w-[20ch] py-4 text-[30px] lg:text-[44px]">Nothing closes in the next 30 days.</p>
          )}
        </div>
        {strip.data ? <TaalStrip items={strip.data.items} today={today} /> : null}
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

      <Tally />
      <BestMatches except={next?.id} />
      <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
        <ListPanel title="Closing this week" to="/discover?view=closing_soon&sort=deadline" query={{ view: 'closing_soon', sort: 'deadline', pageSize: 5 }} empty="Nothing closes in the next 7 days." />
        <ListPanel title="Just found" to="/discover?view=new&sort=newest" query={{ view: 'new', sort: 'newest', pageSize: 5 }} empty="Nothing new this week yet. Seen a poster somewhere? Add it and we’ll read it for you." />
      </div>
    </div>
  );
}
