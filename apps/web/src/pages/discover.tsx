import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { OPPORTUNITY_SORTS, OPPORTUNITY_VIEWS, SINGING_STYLE_LABELS, SINGING_STYLES, type EventMode, type SingingStyle } from '@surtaal/shared';
import { PageHeader } from '../components/layout/app-shell';
import { OpportunityCard } from '../components/opportunity/opportunity-card';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { Checkbox, ChipGroup, Field, Input, Select } from '../components/ui/form';
import { useOpportunities } from '../lib/queries';
import { cn } from '../lib/utils';

const VIEW_LABELS: Record<(typeof OPPORTUNITY_VIEWS)[number], string> = {
  all: 'All open',
  relevant: 'Best matches',
  new: 'New',
  closing_soon: 'Closing soon',
  saved: 'Saved',
  tracking: 'Tracking',
  hidden: 'Hidden',
};
const SORT_LABELS: Record<(typeof OPPORTUNITY_SORTS)[number], string> = { relevance: 'Best match', deadline: 'Deadline soonest', newest: 'Newest', prize: 'Biggest prize' };
const VISIBLE_VIEWS = ['all', 'relevant', 'new', 'closing_soon', 'saved'] as const;

interface FilterState {
  q?: string;
  view: (typeof OPPORTUNITY_VIEWS)[number];
  sort: (typeof OPPORTUNITY_SORTS)[number];
  cities: string[];
  styles: SingingStyle[];
  modes: EventMode[];
  fee: 'any' | 'free' | 'paid';
  minPrize?: number;
  deadlineWithinDays?: number;
  verification: 'any' | 'verified' | 'unverified';
  eligibleOnly: boolean;
  includeClosed: boolean;
  page: number;
  pageSize: number;
}

function useFilters() {
  const [sp, setSp] = useSearchParams();
  const get = (k: string) => sp.get(k) ?? undefined;
  const list = (k: string) => (sp.get(k) ? sp.get(k)!.split(',') : []);
  const query: FilterState = {
    q: get('q'),
    view: (get('view') as FilterState['view']) ?? 'all',
    sort: (get('sort') as FilterState['sort']) ?? 'relevance',
    cities: list('cities'),
    styles: list('styles') as SingingStyle[],
    modes: list('modes') as EventMode[],
    fee: (get('fee') as 'any' | 'free' | 'paid') ?? 'any',
    minPrize: get('minPrize') ? Number(get('minPrize')) : undefined,
    deadlineWithinDays: get('deadlineWithinDays') ? Number(get('deadlineWithinDays')) : undefined,
    verification: (get('verification') as 'any' | 'verified' | 'unverified') ?? 'any',
    eligibleOnly: get('eligibleOnly') === 'true',
    includeClosed: get('includeClosed') === 'true',
    page: Number(get('page') ?? 1),
    pageSize: 18,
  };
  const set = (patch: Record<string, string | string[] | number | boolean | undefined>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      const s = Array.isArray(v) ? v.join(',') : v === undefined || v === false || v === '' ? '' : String(v);
      if (s && !(k === 'view' && s === 'all') && !(k === 'sort' && s === 'relevance') && !(k === 'fee' && s === 'any') && !(k === 'verification' && s === 'any')) next.set(k, s);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    setSp(next, { replace: true });
  };
  const activeCount = ['cities', 'styles', 'modes', 'minPrize', 'deadlineWithinDays', 'eligibleOnly', 'includeClosed'].filter((k) => sp.get(k)).length + (sp.get('fee') ? 1 : 0) + (sp.get('verification') ? 1 : 0);
  return { query, set, activeCount, clear: () => setSp(new URLSearchParams(sp.get('view') ? { view: sp.get('view')! } : {}), { replace: true }) };
}

function Filters({ query, set }: ReturnType<typeof useFilters>) {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="City">
        {(id) => <Input id={id} placeholder="e.g. Pune" defaultValue={query.cities.join(', ')} onBlur={(e) => set({ cities: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} />}
      </Field>
      <Field label="Format">
        {(id) => (
          <Select id={id} value={query.modes?.[0] ?? ''} onChange={(e) => set({ modes: e.target.value ? [e.target.value] : [] })}>
            <option value="">Online or offline</option>
            <option value="online">Has an online option</option>
            <option value="offline">Has an offline round</option>
          </Select>
        )}
      </Field>
      <Field label="Entry fee">
        {(id) => (
          <Select id={id} value={query.fee} onChange={(e) => set({ fee: e.target.value })}>
            <option value="any">Free or paid</option>
            <option value="free">Free only</option>
            <option value="paid">Paid only</option>
          </Select>
        )}
      </Field>
      <Field label="Deadline within">
        {(id) => (
          <Select id={id} value={query.deadlineWithinDays ?? ''} onChange={(e) => set({ deadlineWithinDays: e.target.value || undefined })}>
            <option value="">Any time</option>
            <option value="3">3 days</option>
            <option value="7">7 days</option>
            <option value="14">2 weeks</option>
            <option value="30">30 days</option>
          </Select>
        )}
      </Field>
      <Field label="Minimum prize pool (₹)">
        {(id) => <Input id={id} type="number" min={0} step={1000} inputMode="numeric" placeholder="Any" defaultValue={query.minPrize ?? ''} onBlur={(e) => set({ minPrize: e.target.value || undefined })} />}
      </Field>
      <Field label="Verification">
        {(id) => (
          <Select id={id} value={query.verification} onChange={(e) => set({ verification: e.target.value })}>
            <option value="any">Verified and unverified</option>
            <option value="verified">Verified only</option>
            <option value="unverified">Unverified only</option>
          </Select>
        )}
      </Field>
      <div className="flex flex-col justify-end gap-3 sm:col-span-2">
        <Checkbox checked={!!query.eligibleOnly} onCheckedChange={(v) => set({ eligibleOnly: v })} label="Hide ones I’m not eligible for" />
        <Checkbox checked={!!query.includeClosed} onCheckedChange={(v) => set({ includeClosed: v })} label="Include closed registrations" />
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <ChipGroup label="Singing style" options={SINGING_STYLES.filter((s) => s !== 'other').map((s) => ({ value: s, label: SINGING_STYLE_LABELS[s] }))} value={query.styles} onChange={(v) => set({ styles: v })} />
      </div>
    </div>
  );
}

export function DiscoverPage() {
  const filters = useFilters();
  const { query, set, activeCount } = filters;
  const [open, setOpen] = useState(activeCount > 0);
  const { data, isLoading, isFetching, error, refetch } = useOpportunities(query);
  const pages = useMemo(() => (data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1), [data]);

  return (
    <div>
      <PageHeader title="Discover" description="Every open singing opportunity we’ve found, ranked for you." />

      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <form
            className="relative min-w-64 flex-1"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: (new FormData(e.currentTarget).get('q') as string) || undefined });
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <Input name="q" type="search" aria-label="Search opportunities" placeholder="Search by name, organiser or city" defaultValue={query.q} className="pl-9" />
          </form>
          <Select aria-label="Sort by" value={query.sort} onChange={(e) => set({ sort: e.target.value })} className="w-auto">
            {OPPORTUNITY_SORTS.map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </Select>
          <Button variant="secondary" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="filters">
            <SlidersHorizontal aria-hidden /> Filters{activeCount ? ` (${activeCount})` : ''}
          </Button>
        </div>

        <div role="tablist" aria-label="View" className="-mx-1 flex gap-1 overflow-x-auto border-b border-line px-1">
          {VISIBLE_VIEWS.map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={query.view === v}
              onClick={() => set({ view: v, sort: v === 'closing_soon' ? 'deadline' : v === 'new' ? 'newest' : query.sort })}
              className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[15px]', query.view === v ? 'border-peacock font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')}
            >
              {VIEW_LABELS[v]}
            </button>
          ))}
        </div>

        {open ? (
          <section id="filters" aria-label="Filters" className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <Filters {...filters} />
            {activeCount ? (
              <Button variant="link" className="mt-4" onClick={filters.clear}>
                <X aria-hidden /> Clear filters
              </Button>
            ) : null}
          </section>
        ) : null}

        <p className="text-sm text-muted" aria-live="polite">
          {data ? `${data.total} ${data.total === 1 ? 'opportunity' : 'opportunities'}${isFetching ? ' · updating' : ''}` : '\u00a0'}
        </p>

        {error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-[420px]" />
            ))}
          </div>
        ) : data && data.items.length ? (
          <>
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {data.items.map((o) => (
                <OpportunityCard key={o.id} o={o} />
              ))}
            </div>
            {pages > 1 ? (
              <nav className="flex items-center justify-center gap-3 pt-4" aria-label="Pagination">
                <Button variant="secondary" size="sm" disabled={query.page <= 1} onClick={() => set({ page: query.page - 1 })}>
                  Previous
                </Button>
                <span className="text-sm text-muted">
                  Page {query.page} of {pages}
                </span>
                <Button variant="secondary" size="sm" disabled={query.page >= pages} onClick={() => set({ page: query.page + 1 })}>
                  Next
                </Button>
              </nav>
            ) : null}
          </>
        ) : (
          <EmptyState title={query.view === 'saved' ? 'Nothing saved yet' : 'No opportunities match'}>
            {query.view === 'saved' ? 'Tap the star on any opportunity to save it and get deadline reminders.' : 'Try removing a filter, or include closed registrations to see past competitions.'}
          </EmptyState>
        )}
      </div>
    </div>
  );
}
