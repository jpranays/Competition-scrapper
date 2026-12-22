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

/**
 * The next 30 days as beats of a taal cycle: each day is a beat, the first day of
 * every week is accented like "sam". Registration deadlines sit on their beat.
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
    <section aria-labelledby="taal-heading" className="rounded-[var(--radius-card)] border border-line bg-surface px-5 pb-4 pt-5">
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 id="taal-heading" className="text-lg font-semibold">
          Deadlines in the next 30 days
        </h2>
        <p className="text-sm text-muted">{total === 0 ? 'Nothing due' : `${total} to watch`}</p>
      </div>
      <ol className="grid grid-cols-[repeat(30,minmax(0,1fr))] items-end gap-[3px]" aria-label="Next 30 days">
        {days.map((day, i) => {
          const due = byDay.get(day) ?? [];
          const sam = new Date(`${day}T00:00:00Z`).getUTCDay() === 1; // Monday
          const label = `${formatIsoDate(day, { withWeekday: true })}${due.length ? `: ${due.map((d) => d.title).join(', ')}` : ''}`;
          return (
            <li key={day} className="flex flex-col items-center gap-1.5" aria-label={label}>
              <div className="flex h-10 w-full flex-col-reverse items-center gap-[3px] sm:h-14">
                {due.slice(0, 4).map((o) => (
                  <Link
                    key={o.id}
                    to={`/opportunities/${o.id}`}
                    title={`${o.title} — closes ${formatIsoDate(day)}`}
                    className={cn(
                      'block size-[clamp(6px,1.4vw,12px)] rounded-full ring-2 ring-surface',
                      i <= 3 ? 'bg-danger' : i <= 7 ? 'bg-marigold' : o.tracking?.saved ? 'bg-peacock' : 'bg-ink-soft',
                    )}
                  >
                    <span className="sr-only">{o.title}</span>
                  </Link>
                ))}
              </div>
              <div className={cn('w-full rounded-full', sam ? 'h-3 bg-ink' : 'h-1.5 bg-line-strong', i === 0 && 'bg-peacock')} />
              <span className={cn('numeral text-[11px] font-semibold', i === 0 ? 'text-peacock' : sam ? 'text-ink' : 'text-transparent sm:text-faint')}>
                {Number(day.slice(8))}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-danger" /> within 3 days</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-marigold" /> this week</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-peacock" /> saved</span>
        <span className="inline-flex items-center gap-1.5"><i className="h-2 w-3 rounded-full bg-ink" /> Mondays</span>
      </div>
    </section>
  );
}
