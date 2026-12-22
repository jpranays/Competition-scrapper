import { useMemo } from 'react';
import { Link } from 'react-router';
import { daysUntil, formatIsoDate, todayInIndia, type OpportunityCard } from '@surtaal/shared';
import { cn } from '../../lib/utils';

const DAYS = 30;

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const WEEKDAY = new Intl.DateTimeFormat('en-IN', { weekday: 'narrow', timeZone: 'UTC' });

/**
 * The next 30 days as beats of a taal cycle, played on the green stage. Every day is a beat and the
 * first of each week is accented like "sam". Deadlines are beads on their beat; swipe along on a phone.
 */
export function TaalStrip({ items, today = todayInIndia() }: { items: OpportunityCard[]; today?: string }) {
  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(today, i)), [today]);
  const byDay = useMemo(() => {
    const m = new Map<string, OpportunityCard[]>();
    for (const o of items) {
      if (!o.registrationDeadline) continue;
      const d = daysUntil(o.registrationDeadline, today);
      if (d < 0 || d >= DAYS) continue;
      m.set(o.registrationDeadline, [...(m.get(o.registrationDeadline) ?? []), o]);
    }
    return m;
  }, [items, today]);
  const total = [...byDay.values()].reduce((n, l) => n + l.length, 0);

  return (
    <section aria-labelledby="taal-heading">
      <div className="mb-2 flex items-baseline justify-between gap-4">
        <h2 id="taal-heading" className="text-[17px] font-semibold">
          Deadlines in the next 30 days
        </h2>
        <p className="text-sm text-stage-soft">{total === 0 ? 'Nothing due' : `${total} to watch`}</p>
      </div>
      <ol className="rail relative -mx-5 grid snap-x scroll-px-5 auto-cols-[minmax(38px,1fr)] grid-flow-col items-end overflow-x-auto px-5 pb-1 sm:-mx-8 sm:scroll-px-8 sm:px-8 xl:auto-cols-fr" aria-label="Next 30 days">
        {days.map((day, i) => {
          const due = byDay.get(day) ?? [];
          const date = new Date(`${day}T00:00:00Z`);
          const sam = date.getUTCDay() === 1; // Monday
          const newMonth = i === 0 || day.endsWith('-01');
          const label = `${formatIsoDate(day, { withWeekday: true })}${due.length ? `: ${due.map((d) => d.title).join(', ')}` : ''}`;
          return (
            <li key={day} className="flex snap-start flex-col items-center" aria-label={label}>
              <div className="flex min-h-[62px] w-full flex-col-reverse items-center">
                {due.slice(0, 3).map((o) => (
                  <Link key={o.id} to={`/opportunities/${o.id}`} title={`${o.title}, closes ${formatIsoDate(day)}`} className="group grid h-[26px] w-full place-items-center">
                    <span
                      className={cn(
                        'block size-4 rounded-full transition-transform group-hover:scale-125',
                        i <= 3 ? 'bg-rani-bright' : i <= 7 ? 'bg-marigold' : 'bg-white',
                        o.tracking?.saved && 'ring-[3px] ring-white/35',
                      )}
                    />
                    <span className="sr-only">{o.title}</span>
                  </Link>
                ))}
                {due.length > 3 ? <span className="text-[12px] font-semibold text-stage-soft">+{due.length - 3}</span> : null}
              </div>
              <span aria-hidden className={cn('block w-[calc(100%-6px)] rounded-full', sam ? 'h-2.5 bg-stage-soft' : 'h-1 bg-stage-line', i === 0 && 'h-2.5 bg-marigold')} />
              <span aria-hidden className={cn('mt-2 text-[12px] leading-none', due.length || i === 0 ? 'text-white' : 'text-stage-soft')}>
                {WEEKDAY.format(date)}
              </span>
              <span aria-hidden className={cn('numeral mt-1.5 text-[17px]', due.length || i === 0 ? 'text-white' : 'text-stage-soft')}>
                {Number(day.slice(8))}
              </span>
              <span aria-hidden className="mt-1 h-4 text-[12px] text-stage-soft">{newMonth ? MONTH.format(date) : ''}</span>
            </li>
          );
        })}
      </ol>
      <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-stage-soft">
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-rani-bright" /> 3 days or less</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-marigold" /> this week</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-white" /> later</span>
      </div>
    </section>
  );
}
