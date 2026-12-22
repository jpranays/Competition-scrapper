import { useState, type ReactNode } from 'react';
import { CheckCircle2, CircleAlert, CircleMinus, Mail, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { CORRECTABLE_FIELDS, formatInr, formatIsoDate, type CorrectionInput, type FieldProvenance, type OpportunityDetail } from '@surtaal/shared';
import { useCorrection, useTracking } from '../../lib/queries';
import { cn, PLATFORM_LABELS, relativeTime } from '../../lib/utils';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Badge } from '../ui/feedback';
import { Field, Input, Select, Textarea } from '../ui/form';

export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('min-w-0 border-t-[3px] border-leaf pt-5', className)} aria-label={title}>
      <h2 className="display mb-4 text-[22px] sm:text-[24px]">{title}</h2>
      {children}
    </section>
  );
}

const NOT_STATED = <span className="text-faint">Not stated</span>;

function ProvenanceMark({ p }: { p?: FieldProvenance }) {
  if (!p) return null;
  const map = {
    stated: { label: 'Read from the announcement', cls: 'bg-leaf' },
    inferred: { label: 'Interpreted by AI — double-check', cls: 'bg-marigold' },
    user_corrected: { label: 'Corrected by a user', cls: 'bg-ok' },
    admin_verified: { label: 'Verified by an admin', cls: 'bg-ok' },
  } as const;
  const m = map[p];
  return <span title={m.label} aria-label={m.label} className={cn('ml-1.5 inline-block size-1.5 translate-y-[-2px] rounded-full', m.cls)} />;
}

export function FactList({ rows, provenance }: { rows: [string, ReactNode, string?][]; provenance: Record<string, FieldProvenance> }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value, key]) => (
        <div key={label} className="grid grid-cols-[minmax(104px,36%)_1fr] gap-4 py-2.5 first:pt-0">
          <dt className="text-[15px] text-muted">{label}</dt>
          <dd className="min-w-0 break-words text-[15px]">
            {value ?? NOT_STATED}
            {key ? <ProvenanceMark p={provenance[key]} /> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function MatchReasons({ o }: { o: OpportunityDetail }) {
  if (!o.match) return null;
  const icon = { positive: <CheckCircle2 className="size-4 text-ok" />, neutral: <CircleMinus className="size-4 text-faint" />, negative: <CircleAlert className="size-4 text-danger" /> };
  return (
    <ul className="flex flex-col gap-2">
      {o.match.reasons.map((r, i) => (
        <li key={i} className="flex items-start gap-2 text-[15px]">
          <span className="mt-1 shrink-0" aria-label={r.kind}>
            {icon[r.kind]}
          </span>
          {r.text}
        </li>
      ))}
    </ul>
  );
}

export function Schedule({ o }: { o: OpportunityDetail }) {
  const items = [
    ...(o.registration.opensOn ? [{ key: 'open', date: o.registration.opensOn, end: null, title: 'Registration opens', detail: null }] : []),
    ...(o.registration.deadline ? [{ key: 'deadline', date: o.registration.deadline, end: null, title: 'Registration deadline', detail: o.registration.feeText }] : []),
    ...o.rounds.map((r) => ({
      key: r.id,
      date: r.startDate ?? r.endDate,
      end: r.startDate && r.endDate && r.endDate !== r.startDate ? r.endDate : null,
      title: r.name ?? `Round ${r.roundNumber ?? ''}`,
      detail: [r.mode === 'online' ? 'Online' : r.mode === 'hybrid' ? 'Online or in person' : r.mode === 'offline' ? 'In person' : null, r.venue, r.onlinePlatform, r.submissionRequirements, r.songDuration ? `Duration: ${r.songDuration}` : null, r.notes]
        .filter(Boolean)
        .join(' — '),
    })),
  ].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));

  if (!items.length) return <p className="text-[15px] text-muted">No dates were stated on the announcement.</p>;
  return (
    <ol className="relative ml-2 border-l-2 border-line">
      {items.map((it) => (
        <li key={it.key} className="relative pb-5 pl-6 last:pb-0">
          <span className={cn('absolute -left-[7px] top-1.5 size-3 rounded-full border-2 border-surface', it.key === 'deadline' ? 'bg-marigold' : 'bg-ink')} aria-hidden />
          <p className="numeral text-xl">
            {it.date ? formatIsoDate(it.date, { withWeekday: true }) : 'Date not stated'}
            {it.end ? ` – ${formatIsoDate(it.end)}` : ''}
          </p>
          <p className="font-medium">{it.title}</p>
          {it.detail ? <p className="text-[15px] text-muted">{it.detail}</p> : null}
        </li>
      ))}
    </ol>
  );
}

export function Contacts({ o }: { o: OpportunityDetail }) {
  const { phones, emails } = o.registration;
  if (!phones.length && !emails.length) return NOT_STATED;
  return (
    <div className="flex flex-col gap-1.5">
      {phones.map((p) => (
        <a key={p} href={`tel:+91${p}`} className="inline-flex items-center gap-2 text-leaf hover:underline">
          <Phone className="size-4" aria-hidden /> {p.replace(/(\d{5})(\d{5})/, '$1 $2')}
        </a>
      ))}
      {emails.map((e) => (
        <a key={e} href={`mailto:${e}`} className="inline-flex items-center gap-2 break-all text-leaf hover:underline">
          <Mail className="size-4 shrink-0" aria-hidden /> {e}
        </a>
      ))}
    </div>
  );
}

export function SourcesList({ o }: { o: OpportunityDetail }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {o.sources.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-4 py-2.5">
          <div className="min-w-0">
            <p className="font-medium">{PLATFORM_LABELS[s.platform] ?? s.platform}</p>
            <p className="truncate text-sm text-muted">
              {s.url ?? s.title ?? 'Submitted poster'} — found {relativeTime(s.discoveredAt)}
            </p>
          </div>
          <div className="flex shrink-0 gap-3 text-sm">
            {s.posterUrl ? (
              <a href={s.posterUrl} target="_blank" rel="noreferrer" className="text-leaf hover:underline">
                Poster
              </a>
            ) : null}
            {s.url ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="text-leaf hover:underline">
                Open
              </a>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ExtractionInfo({ o }: { o: OpportunityDetail }) {
  const pct = o.confidence === null ? null : Math.round(o.confidence * 100);
  return (
    <div className="flex flex-col gap-3 text-[15px]">
      <p>
        {pct === null ? 'Added manually.' : <>Extraction confidence <strong className="numeral text-xl">{pct}%</strong>{o.lastExtractedAt ? `, read ${relativeTime(o.lastExtractedAt)}` : ''}.</>}{' '}
        Dots next to facts show where they came from:
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-leaf" /> read from the announcement</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-marigold" /> interpreted, double-check</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-ok" /> corrected or verified by a person</span>
      </div>
      {o.originalText ? (
        <details className="rounded-[var(--radius-control)] border border-line bg-paper px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Original text from the announcement</summary>
          <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap font-sans text-[15px] leading-relaxed">{o.originalText}</pre>
        </details>
      ) : null}
    </div>
  );
}

const FIELD_LABELS: Record<(typeof CORRECTABLE_FIELDS)[number], string> = {
  title: 'Name',
  organizer: 'Organiser',
  description: 'Description',
  city: 'City',
  state: 'State',
  venue: 'Venue',
  mode: 'Online / offline',
  registrationDeadline: 'Registration deadline (YYYY-MM-DD)',
  registrationOpensOn: 'Registration opens (YYYY-MM-DD)',
  registrationUrl: 'Registration link',
  feeInr: 'Entry fee (₹)',
  totalPrizeInr: 'Total prize pool (₹)',
  finaleDate: 'Finale date (YYYY-MM-DD)',
  minAge: 'Minimum age',
  maxAge: 'Maximum age',
  contactPhones: 'Contact numbers',
  contactEmails: 'Contact emails',
  other: 'Something else',
};

export function CorrectionDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<CorrectionInput>({ field: 'registrationDeadline', value: '', note: '' });
  const m = useCorrection(id);
  return (
    <>
      <Button variant="link" onClick={() => setOpen(true)}>
        Suggest a correction
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title="Suggest a correction" description="An admin checks it against the source before it’s applied.">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate(form, {
              onSuccess: () => {
                toast.success('Correction sent for review');
                setOpen(false);
                setForm({ field: 'registrationDeadline', value: '', note: '' });
              },
            });
          }}
        >
          <Field label="What’s wrong?">
            {(fid) => (
              <Select id={fid} value={form.field} onChange={(e) => setForm({ ...form, field: e.target.value as CorrectionInput['field'] })}>
                {CORRECTABLE_FIELDS.map((f) => (
                  <option key={f} value={f}>
                    {FIELD_LABELS[f]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Correct value">{(fid) => <Input id={fid} required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />}</Field>
          <Field label="Where did you see this? (optional)">{(fid) => <Textarea id={fid} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}</Field>
          {m.error ? <p className="text-sm text-danger">{m.error.message}</p> : null}
          <Button type="submit" loading={m.isPending} className="self-start">
            Send correction
          </Button>
        </form>
      </Dialog>
    </>
  );
}

export function NotesPanel({ o }: { o: OpportunityDetail }) {
  const m = useTracking(o.id);
  const [notes, setNotes] = useState(o.trackingDetail?.notes ?? '');
  const [reminder, setReminder] = useState(o.trackingDetail?.reminderAt ? toLocalInput(o.trackingDetail.reminderAt) : '');
  return (
    <div className="flex flex-col gap-4">
      <Field label="My notes" hint="Song choices, documents to prepare, who to call…">
        {(id, desc) => <Textarea id={id} aria-describedby={desc} value={notes} onChange={(e) => setNotes(e.target.value)} />}
      </Field>
      <Field label="Remind me at">{(id) => <Input id={id} type="datetime-local" value={reminder} onChange={(e) => setReminder(e.target.value)} className="max-w-64" />}</Field>
      <Button
        variant="secondary"
        className="self-start"
        loading={m.isPending}
        onClick={() =>
          m.mutate(
            { notes: notes || null, reminderAt: reminder ? new Date(reminder).toISOString() : null },
            { onSuccess: () => toast.success('Saved') },
          )
        }
      >
        Save notes
      </Button>
      {o.trackingDetail?.history.length ? (
        <div>
          <p className="mb-2 text-sm font-medium text-ink-soft">History</p>
          <ul className="flex flex-col gap-1 text-sm text-muted">
            {o.trackingDetail.history.map((h, i) => (
              <li key={i}>
                <Badge tone="leaf">{h.status.replace('_', ' ')}</Badge> {new Date(h.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const money = (n: number | null) => (n === null ? null : n === 0 ? 'Free' : formatInr(n));
