import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { COMPETITION_TYPES, EVENT_MODES, PARTICIPATION_TYPES, SINGING_STYLE_LABELS, SINGING_STYLES, type CompetitionInput, type RoundInput } from '@surtaal/shared';
import { Button } from '../../components/ui/button';
import { Badge, ErrorState, Skeleton } from '../../components/ui/feedback';
import { ChipGroup, Field, Input, Select, Textarea } from '../../components/ui/form';
import { api } from '../../lib/api';
import { useAdminAction, useAdminQuery } from './shared';

const EMPTY: CompetitionInput = {
  title: '',
  organizerName: null,
  description: null,
  competitionType: 'competition',
  styles: [],
  languages: [],
  mode: null,
  city: null,
  state: null,
  venue: null,
  finaleDate: null,
  finaleVenue: null,
  totalPrizeInr: null,
  prizeText: null,
  certificates: null,
  benefits: [],
  registration: { opensOn: null, deadline: null, feeInr: null, feeText: null, url: null, phones: [], emails: [], instructions: null },
  eligibility: { minAge: null, maxAge: null, genderRestriction: null, studentStatus: null, experienceRequirement: null, participationTypes: [], otherRestrictions: [] },
  rounds: [],
  sourceUrl: null,
};
const EMPTY_ROUND: RoundInput = { roundNumber: null, name: null, kind: 'audition', mode: null, startDate: null, endDate: null, venue: null, city: null, onlinePlatform: null, submissionRequirements: null, songDuration: null, notes: null };

const s = (v: string) => (v.trim() === '' ? null : v);
const n = (v: string) => (v.trim() === '' ? null : Number(v));
const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <legend className="px-1 text-lg font-semibold">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

interface Loaded {
  input: CompetitionInput;
  meta: { id: string; status: string; verificationStatus: string; confidence: number | null; originalText: string | null; posterUrl: string | null };
}

export function CompetitionEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const loaded = useAdminQuery<Loaded>(`/admin/competitions/${id ?? 'new'}`, { enabled: !isNew });
  const [f, setF] = useState<CompetitionInput>(EMPTY);
  const [mergeTarget, setMergeTarget] = useState('');
  useEffect(() => {
    if (!isNew && loaded.data) setF(loaded.data.input);
  }, [isNew, loaded.data]);

  const save = useAdminAction(async () => {
    if (isNew) {
      const r = await api.post<{ id: string }>('/admin/competitions', f);
      navigate(`/admin/opportunities/${r.id}`, { replace: true });
    } else await api.put(`/admin/competitions/${id}`, f);
  }, isNew ? 'Listing created' : 'Changes saved');
  const status = useAdminAction((action: string) => api.post(`/admin/competitions/${id}/status`, { action }), 'Status updated');
  const merge = useAdminAction(() => api.post(`/admin/competitions/${id}/merge`, { targetId: mergeTarget.trim() }), 'Merged');

  if (!isNew && loaded.error) return <ErrorState error={loaded.error} onRetry={() => loaded.refetch()} />;
  if (!isNew && !loaded.data) return <Skeleton className="h-96" />;
  const reg = f.registration;
  const el = f.eligibility;
  const setReg = (p: Partial<CompetitionInput['registration']>) => setF({ ...f, registration: { ...reg, ...p } });
  const setEl = (p: Partial<CompetitionInput['eligibility']>) => setF({ ...f, eligibility: { ...el, ...p } });
  const setRound = (i: number, p: Partial<RoundInput>) => setF({ ...f, rounds: f.rounds.map((r, j) => (j === i ? { ...r, ...p } : r)) });

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-xl font-semibold">{isNew ? 'Add an opportunity' : 'Edit listing'}</h2>
          {loaded.data && !isNew ? <Badge>{loaded.data.meta.status.replace('_', ' ')}</Badge> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {!isNew ? (
            <>
              <Button type="button" variant="secondary" size="sm" asChild>
                <Link to={`/opportunities/${id}`}>View as user</Link>
              </Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => status.mutate('verify')}>Mark verified</Button>
              <Button type="button" variant="secondary" size="sm" onClick={() => status.mutate('expire')}>Mark finished</Button>
              <Button type="button" variant="danger" size="sm" onClick={() => status.mutate('reject')}>Reject</Button>
            </>
          ) : null}
        </div>
      </div>
      <p className="text-[15px] text-muted">Fields you change are marked admin-verified and won’t be overwritten by automatic merges. Leave unknown fields empty — never guess.</p>

      <Group title="Basics">
        <Field label="Title" className="sm:col-span-2">{(i) => <Input id={i} required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Organiser">{(i) => <Input id={i} value={f.organizerName ?? ''} onChange={(e) => setF({ ...f, organizerName: s(e.target.value) })} />}</Field>
        <Field label="Type">
          {(i) => (
            <Select id={i} value={f.competitionType ?? ''} onChange={(e) => setF({ ...f, competitionType: (s(e.target.value) as CompetitionInput['competitionType']) })}>
              <option value="">Not stated</option>
              {COMPETITION_TYPES.map((t) => <option key={t} value={t}>{t.replace('_', ' ')}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Description" className="sm:col-span-2">{(i) => <Textarea id={i} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: s(e.target.value) })} />}</Field>
        <div className="sm:col-span-2">
          <ChipGroup label="Styles" options={SINGING_STYLES.map((x) => ({ value: x, label: SINGING_STYLE_LABELS[x] }))} value={f.styles} onChange={(v) => setF({ ...f, styles: v })} />
        </div>
        <Field label="Song languages (comma separated)">{(i) => <Input id={i} value={f.languages.join(', ')} onChange={(e) => setF({ ...f, languages: list(e.target.value) })} />}</Field>
        {isNew ? <Field label="Original source URL">{(i) => <Input id={i} type="url" value={f.sourceUrl ?? ''} onChange={(e) => setF({ ...f, sourceUrl: s(e.target.value) })} />}</Field> : null}
      </Group>

      <Group title="Location">
        <Field label="Format">
          {(i) => (
            <Select id={i} value={f.mode ?? ''} onChange={(e) => setF({ ...f, mode: s(e.target.value) as CompetitionInput['mode'] })}>
              <option value="">Not stated</option>
              {EVENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          )}
        </Field>
        <Field label="City">{(i) => <Input id={i} value={f.city ?? ''} onChange={(e) => setF({ ...f, city: s(e.target.value) })} />}</Field>
        <Field label="State">{(i) => <Input id={i} value={f.state ?? ''} onChange={(e) => setF({ ...f, state: s(e.target.value) })} />}</Field>
        <Field label="Venue">{(i) => <Input id={i} value={f.venue ?? ''} onChange={(e) => setF({ ...f, venue: s(e.target.value) })} />}</Field>
      </Group>

      <Group title="Registration">
        <Field label="Opens on">{(i) => <Input id={i} type="date" value={reg.opensOn ?? ''} onChange={(e) => setReg({ opensOn: s(e.target.value) })} />}</Field>
        <Field label="Deadline">{(i) => <Input id={i} type="date" value={reg.deadline ?? ''} onChange={(e) => setReg({ deadline: s(e.target.value) })} />}</Field>
        <Field label="Entry fee (₹, 0 = free)">{(i) => <Input id={i} type="number" min={0} value={reg.feeInr ?? ''} onChange={(e) => setReg({ feeInr: n(e.target.value) })} />}</Field>
        <Field label="Fee text">{(i) => <Input id={i} value={reg.feeText ?? ''} onChange={(e) => setReg({ feeText: s(e.target.value) })} />}</Field>
        <Field label="Registration link" className="sm:col-span-2">{(i) => <Input id={i} type="url" value={reg.url ?? ''} onChange={(e) => setReg({ url: s(e.target.value) })} />}</Field>
        <Field label="Phones (comma separated)">{(i) => <Input id={i} value={reg.phones.join(', ')} onChange={(e) => setReg({ phones: list(e.target.value) })} />}</Field>
        <Field label="Emails (comma separated)">{(i) => <Input id={i} value={reg.emails.join(', ')} onChange={(e) => setReg({ emails: list(e.target.value) })} />}</Field>
        <Field label="How to apply" className="sm:col-span-2">{(i) => <Textarea id={i} value={reg.instructions ?? ''} onChange={(e) => setReg({ instructions: s(e.target.value) })} />}</Field>
      </Group>

      <Group title="Eligibility">
        <Field label="Minimum age">{(i) => <Input id={i} type="number" min={0} value={el.minAge ?? ''} onChange={(e) => setEl({ minAge: n(e.target.value) })} />}</Field>
        <Field label="Maximum age">{(i) => <Input id={i} type="number" min={0} value={el.maxAge ?? ''} onChange={(e) => setEl({ maxAge: n(e.target.value) })} />}</Field>
        <Field label="Gender restriction">
          {(i) => (
            <Select id={i} value={el.genderRestriction ?? ''} onChange={(e) => setEl({ genderRestriction: s(e.target.value) as CompetitionInput['eligibility']['genderRestriction'] })}>
              <option value="">None stated</option><option value="female">Female only</option><option value="male">Male only</option><option value="other">Other</option>
            </Select>
          )}
        </Field>
        <Field label="Students / professionals">
          {(i) => (
            <Select id={i} value={el.studentStatus ?? ''} onChange={(e) => setEl({ studentStatus: s(e.target.value) as CompetitionInput['eligibility']['studentStatus'] })}>
              <option value="">Not stated</option><option value="students_only">Students only</option><option value="professionals_only">Professionals only</option><option value="amateurs_only">Amateurs only</option>
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <ChipGroup label="Entries" options={PARTICIPATION_TYPES.map((p) => ({ value: p, label: p }))} value={el.participationTypes} onChange={(v) => setEl({ participationTypes: v })} />
        </div>
        <Field label="Experience requirement">{(i) => <Input id={i} value={el.experienceRequirement ?? ''} onChange={(e) => setEl({ experienceRequirement: s(e.target.value) })} />}</Field>
        <Field label="Other conditions (comma separated)">{(i) => <Input id={i} value={el.otherRestrictions.join(', ')} onChange={(e) => setEl({ otherRestrictions: list(e.target.value) })} />}</Field>
      </Group>

      <fieldset className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
        <legend className="px-1 text-lg font-semibold">Rounds</legend>
        <div className="flex flex-col gap-4">
          {f.rounds.map((r, i) => (
            <div key={i} className="grid gap-3 rounded-[var(--radius-control)] border border-line p-4 sm:grid-cols-4">
              <Field label="Name" className="sm:col-span-2">{(id_) => <Input id={id_} value={r.name ?? ''} onChange={(e) => setRound(i, { name: s(e.target.value) })} />}</Field>
              <Field label="Kind">
                {(id_) => (
                  <Select id={id_} value={r.kind ?? ''} onChange={(e) => setRound(i, { kind: s(e.target.value) as RoundInput['kind'] })}>
                    <option value="audition">Audition</option><option value="semi_final">Semi-final</option><option value="final">Final</option><option value="workshop">Workshop</option><option value="other">Other</option>
                  </Select>
                )}
              </Field>
              <Field label="Format">
                {(id_) => (
                  <Select id={id_} value={r.mode ?? ''} onChange={(e) => setRound(i, { mode: s(e.target.value) as RoundInput['mode'] })}>
                    <option value="">Not stated</option>{EVENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Start">{(id_) => <Input id={id_} type="date" value={r.startDate ?? ''} onChange={(e) => setRound(i, { startDate: s(e.target.value) })} />}</Field>
              <Field label="End">{(id_) => <Input id={id_} type="date" value={r.endDate ?? ''} onChange={(e) => setRound(i, { endDate: s(e.target.value) })} />}</Field>
              <Field label="Venue">{(id_) => <Input id={id_} value={r.venue ?? ''} onChange={(e) => setRound(i, { venue: s(e.target.value) })} />}</Field>
              <Field label="Online platform">{(id_) => <Input id={id_} value={r.onlinePlatform ?? ''} onChange={(e) => setRound(i, { onlinePlatform: s(e.target.value) })} />}</Field>
              <Field label="Submission requirements" className="sm:col-span-2">{(id_) => <Input id={id_} value={r.submissionRequirements ?? ''} onChange={(e) => setRound(i, { submissionRequirements: s(e.target.value) })} />}</Field>
              <Field label="Song duration">{(id_) => <Input id={id_} value={r.songDuration ?? ''} onChange={(e) => setRound(i, { songDuration: s(e.target.value) })} />}</Field>
              <div className="flex items-end">
                <Button type="button" variant="ghost" size="sm" onClick={() => setF({ ...f, rounds: f.rounds.filter((_, j) => j !== i) })}>
                  <Trash2 aria-hidden /> Remove round
                </Button>
              </div>
            </div>
          ))}
          <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => setF({ ...f, rounds: [...f.rounds, { ...EMPTY_ROUND, roundNumber: f.rounds.length + 1 }] })}>
            <Plus aria-hidden /> Add round
          </Button>
        </div>
      </fieldset>

      <Group title="Finale & prizes">
        <Field label="Finale date">{(i) => <Input id={i} type="date" value={f.finaleDate ?? ''} onChange={(e) => setF({ ...f, finaleDate: s(e.target.value) })} />}</Field>
        <Field label="Finale venue">{(i) => <Input id={i} value={f.finaleVenue ?? ''} onChange={(e) => setF({ ...f, finaleVenue: s(e.target.value) })} />}</Field>
        <Field label="Total prize pool (₹)">{(i) => <Input id={i} type="number" min={0} value={f.totalPrizeInr ?? ''} onChange={(e) => setF({ ...f, totalPrizeInr: n(e.target.value) })} />}</Field>
        <Field label="Prize details">{(i) => <Input id={i} value={f.prizeText ?? ''} onChange={(e) => setF({ ...f, prizeText: s(e.target.value) })} />}</Field>
        <Field label="Certificates">
          {(i) => (
            <Select id={i} value={f.certificates === null ? '' : String(f.certificates)} onChange={(e) => setF({ ...f, certificates: e.target.value === '' ? null : e.target.value === 'true' })}>
              <option value="">Not stated</option><option value="true">Yes</option><option value="false">No</option>
            </Select>
          )}
        </Field>
        <Field label="Other benefits (comma separated)">{(i) => <Input id={i} value={f.benefits.join(', ')} onChange={(e) => setF({ ...f, benefits: list(e.target.value) })} />}</Field>
      </Group>

      <div className="sticky bottom-20 z-10 flex items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" loading={save.isPending}>{isNew ? 'Create listing' : 'Save changes'}</Button>
        {save.error ? <p className="text-sm text-danger">{save.error.message}</p> : null}
      </div>

      {!isNew ? (
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <h3 className="font-semibold">Merge into another listing</h3>
          <p className="text-sm text-muted">Moves all sources and users’ tracking to the target and marks this one as merged.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Input aria-label="Target listing id" placeholder="Target listing id" value={mergeTarget} onChange={(e) => setMergeTarget(e.target.value)} className="max-w-sm" />
            <Button type="button" variant="secondary" disabled={!mergeTarget.trim()} loading={merge.isPending} onClick={() => merge.mutate(undefined, { onSuccess: () => { toast.success('Merged'); navigate(`/admin/opportunities/${mergeTarget.trim()}`); } })}>
              Merge
            </Button>
          </div>
          {loaded.data?.meta.originalText ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium">Original extracted text</summary>
              <pre className="mt-2 whitespace-pre-wrap font-sans text-[15px]">{loaded.data.meta.originalText}</pre>
            </details>
          ) : null}
        </section>
      ) : null}
    </form>
  );
}
