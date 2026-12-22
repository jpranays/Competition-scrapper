import { useState } from 'react';
import { Play, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { Badge, ErrorState, Skeleton } from '../../components/ui/feedback';
import { Field, Input, Select, Textarea } from '../../components/ui/form';
import { Switch as RSwitch } from 'radix-ui';
import { api } from '../../lib/api';
import { relativeTime } from '../../lib/utils';
import { Table, Td, useAdminAction, useAdminQuery } from './shared';

interface Source {
  id: string;
  key: string;
  type: string;
  name: string;
  description: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  health: string;
  healthDetail: string | null;
  lastRunAt: string | null;
  lastError: string | null;
  totalCandidates: number;
  mode: 'pull' | 'push';
  budget: { limit: number; used: number; unit: 'searches' | 'usd'; period: 'month' | 'once'; searchesLeftToday: number } | null;
}

function budgetText(b: NonNullable<Source['budget']>) {
  const used = b.unit === 'usd' ? `$${b.used.toFixed(2)} of $${b.limit}` : `${b.used} of ${b.limit} searches`;
  return `${used} used ${b.period === 'month' ? 'this month' : 'in total'}, ${b.searchesLeftToday} left today`;
}

interface Keyword {
  id: string;
  query: string;
  language: string;
  enabled: boolean;
  generated: boolean;
  lastRunAt: string | null;
}

const HEALTH_TONE: Record<string, 'ok' | 'marigold' | 'danger' | 'neutral' | 'peacock'> = { healthy: 'ok', degraded: 'marigold', failing: 'danger', not_configured: 'neutral', disabled: 'neutral', manual: 'peacock' };
const HEALTH_LABEL: Record<string, string> = { healthy: 'Healthy', degraded: 'Degraded', failing: 'Failing', not_configured: 'Needs setup', disabled: 'Disabled', manual: 'Receives forwards' };

function ConfigDialog({ s, onClose }: { s: Source; onClose: () => void }) {
  const [text, setText] = useState(JSON.stringify(s.config, null, 2));
  const [err, setErr] = useState<string | null>(null);
  const save = useAdminAction((config: Record<string, unknown>) => api.patch(`/admin/sources/${s.id}`, { config }), 'Source updated');
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`Configure ${s.name}`} description={s.description ?? undefined}>
      <Field label="Configuration (JSON)" hint={s.type === 'website' ? 'e.g. { "urls": ["https://academy.example/events"] }' : s.type === 'rss' ? 'e.g. { "feeds": ["https://site.example/feed.xml"] }' : s.type === 'telegram_channel' ? 'e.g. { "channelIds": ["-1001234567890"] } — the bot must be an admin of the channel' : undefined}>
        {(id, d) => <Textarea id={id} aria-describedby={d} rows={10} className="font-mono text-sm" value={text} onChange={(e) => setText(e.target.value)} />}
      </Field>
      {err ? <p className="mt-2 text-sm text-danger">{err}</p> : null}
      <Button
        className="mt-4"
        loading={save.isPending}
        onClick={() => {
          try {
            save.mutate(JSON.parse(text), { onSuccess: onClose });
            setErr(null);
          } catch {
            setErr('That isn’t valid JSON');
          }
        }}
      >
        Save configuration
      </Button>
    </Dialog>
  );
}

function Keywords() {
  const { data } = useAdminQuery<Keyword[]>('/admin/keywords');
  const [q, setQ] = useState('');
  const [lang, setLang] = useState('en');
  const add = useAdminAction(() => api.post('/admin/keywords', { query: q, language: lang }), 'Keyword added');
  const toggle = useAdminAction((k: Keyword) => api.patch(`/admin/keywords/${k.id}`, { enabled: !k.enabled }));
  const del = useAdminAction((k: Keyword) => api.del(`/admin/keywords/${k.id}`), 'Keyword removed');
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Search keywords</h2>
      <p className="text-sm text-muted">Used by web, Google and YouTube search sources. Each run takes the least recently used ones; new ones are also generated from discovered competitions.</p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(undefined, { onSuccess: () => setQ('') });
        }}
      >
        <Input aria-label="New keyword" placeholder="e.g. Sufi singing competition Mumbai" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-md" />
        <Select aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)} className="w-28">
          {['en', 'hi', 'mr', 'ta', 'te', 'kn', 'bn', 'gu'].map((l) => <option key={l}>{l}</option>)}
        </Select>
        <Button type="submit" variant="secondary" disabled={q.trim().length < 3} loading={add.isPending}><Plus aria-hidden /> Add</Button>
      </form>
      <ul className="flex flex-wrap gap-2">
        {data?.map((k) => (
          <li key={k.id} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${k.enabled ? 'border-line-strong bg-surface' : 'border-line bg-paper text-faint line-through'}`}>
            <button type="button" onClick={() => toggle.mutate(k)} title={k.enabled ? 'Pause' : 'Enable'}>
              {k.query}
            </button>
            {k.language !== 'en' ? <span className="text-faint">{k.language}</span> : null}
            {k.generated ? <span className="text-faint" title="Generated automatically">auto</span> : null}
            <button type="button" aria-label={`Remove ${k.query}`} onClick={() => del.mutate(k)} className="text-faint hover:text-danger">
              <Trash2 className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SourcesPage() {
  const { data, isLoading, error, refetch } = useAdminQuery<Source[]>('/admin/sources');
  const [editing, setEditing] = useState<Source | null>(null);
  const toggle = useAdminAction((s: Source) => api.patch(`/admin/sources/${s.id}`, { enabled: !s.enabled }));
  const run = useAdminAction((key: string) => api.post('/admin/discovery/run', { sourceKeys: [key] }), 'Run queued');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-80" />;
  return (
    <div className="flex flex-col gap-8">
      <Table head={['Source', 'Status', 'Last run', 'Found', 'On', '']}>
        {data.map((s) => (
          <tr key={s.id}>
            <Td>
              <p className="font-medium">{s.name}</p>
              <p className="max-w-md text-sm text-muted">{s.description}</p>
            </Td>
            <Td>
              <Badge tone={HEALTH_TONE[s.health] ?? 'neutral'}>{HEALTH_LABEL[s.health] ?? s.health}</Badge>
              {s.healthDetail ? <p className="mt-1 max-w-xs text-sm text-muted">{s.healthDetail}</p> : null}
              {s.budget && s.health !== 'not_configured' ? <p className="mt-1 max-w-xs text-sm text-muted">{budgetText(s.budget)}</p> : null}
              {s.lastError ? <p className="mt-1 max-w-xs text-sm text-danger">{s.lastError}</p> : null}
            </Td>
            <Td className="whitespace-nowrap text-sm text-muted">{s.lastRunAt ? relativeTime(s.lastRunAt) : '—'}</Td>
            <Td>{s.totalCandidates}</Td>
            <Td>
              <RSwitch.Root aria-label={`Enable ${s.name}`} checked={s.enabled} onCheckedChange={() => toggle.mutate(s)} className="relative h-6 w-10 rounded-full bg-line-strong data-[state=checked]:bg-peacock">
                <RSwitch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[18px]" />
              </RSwitch.Root>
            </Td>
            <Td className="whitespace-nowrap">
              {['website', 'rss', 'telegram_channel', 'youtube'].includes(s.type) ? (
                <Button size="sm" variant="ghost" onClick={() => setEditing(s)}>Configure</Button>
              ) : null}
              {s.mode === 'pull' ? (
                <Button size="sm" variant="ghost" disabled={s.health === 'not_configured' || !s.enabled} onClick={() => run.mutate(s.key)}>
                  <Play aria-hidden /> Run
                </Button>
              ) : null}
            </Td>
          </tr>
        ))}
      </Table>
      {editing ? <ConfigDialog s={editing} onClose={() => setEditing(null)} /> : null}
      <Keywords />
    </div>
  );
}
