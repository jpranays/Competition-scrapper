import { Link, useSearchParams } from 'react-router';
import { RotateCw } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../../components/ui/feedback';
import { api } from '../../lib/api';
import { cn, PLATFORM_LABELS, relativeTime } from '../../lib/utils';
import { Table, Td, useAdminAction, useAdminQuery } from './shared';

const TABS = [
  { key: 'announcements', label: 'Incoming items' },
  { key: 'jobs', label: 'Discovery runs' },
  { key: 'extraction', label: 'AI extraction log' },
  { key: 'notifications', label: 'Alert delivery' },
];

const STATUS_TONE: Record<string, 'ok' | 'marigold' | 'danger' | 'neutral' | 'peacock'> = {
  linked: 'ok', succeeded: 'ok', sent: 'ok', needs_review: 'marigold', partial: 'marigold', pending: 'peacock', processing: 'peacock', running: 'peacock', failed: 'danger', not_relevant: 'neutral', cancelled: 'neutral', skipped: 'neutral',
};

function Announcements() {
  const { data, isLoading, error, refetch } = useAdminQuery<{ id: string; platform: string; url: string | null; title: string | null; text: string | null; status: string; statusDetail: string | null; submittedVia: string; submitter: string | null; source: string | null; competitionId: string | null; discoveredAt: string }[]>('/admin/announcements?pageSize=60', { refetchInterval: 10_000 });
  const reprocess = useAdminAction((id: string) => api.post(`/admin/announcements/${id}/reprocess`, {}), 'Queued for reprocessing');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-60" />;
  if (!data.length) return <EmptyState title="Nothing received yet">Submissions, Telegram forwards and discovered items appear here.</EmptyState>;
  return (
    <Table head={['Item', 'Via', 'Result', 'When', '']}>
      {data.map((a) => (
        <tr key={a.id}>
          <Td>
            <p className="line-clamp-1 font-medium">{a.title ?? a.url ?? a.text ?? 'Poster'}</p>
            {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer nofollow" className="line-clamp-1 text-sm text-peacock hover:underline">{a.url}</a> : null}
          </Td>
          <Td className="text-sm">
            {PLATFORM_LABELS[a.platform] ?? a.platform}
            <span className="block text-muted">{a.source ?? a.submitter ?? a.submittedVia}</span>
          </Td>
          <Td>
            <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{a.status.replace('_', ' ')}</Badge>
            {a.statusDetail ? <p className="mt-1 max-w-sm text-sm text-muted">{a.statusDetail}</p> : null}
            {a.competitionId ? <Link to={`/admin/opportunities/${a.competitionId}`} className="text-sm text-peacock hover:underline">Open listing</Link> : null}
          </Td>
          <Td className="whitespace-nowrap text-sm text-muted">{relativeTime(a.discoveredAt)}</Td>
          <Td>
            <Button size="sm" variant="ghost" onClick={() => reprocess.mutate(a.id)} title="Run extraction again">
              <RotateCw aria-hidden /> Retry
            </Button>
          </Td>
        </tr>
      ))}
    </Table>
  );
}

function Jobs() {
  const { data, isLoading, error, refetch } = useAdminQuery<{ id: string; trigger: string; status: string; sourceKeys: string[]; candidatesFound: number; newAnnouncements: number; queriesRun: number; errors: { source: string; message: string }[]; log: { at: string; level: string; message: string }[]; startedAt: string; finishedAt: string | null }[]>('/admin/jobs', { refetchInterval: 10_000 });
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-60" />;
  if (!data.length) return <EmptyState title="No discovery runs yet">Runs happen on the schedule set in Admin → Settings, or with “Run now”.</EmptyState>;
  return (
    <ul className="flex flex-col gap-3">
      {data.map((j) => (
        <li key={j.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={STATUS_TONE[j.status] ?? 'neutral'}>{j.status}</Badge>
            <span className="text-[15px]">{j.trigger === 'manual' ? 'Manual run' : 'Scheduled run'}, {relativeTime(j.startedAt)}</span>
            <span className="text-sm text-muted">{j.sourceKeys.join(', ') || 'no sources configured'}; {j.queriesRun} queries; {j.candidatesFound} candidates; {j.newAnnouncements} new</span>
          </div>
          {j.errors.length ? <ul className="mt-2 text-sm text-danger">{j.errors.map((e, i) => <li key={i}>{e.source}: {e.message}</li>)}</ul> : null}
          {j.log.length ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-muted">Log ({j.log.length} lines)</summary>
              <ol className="mt-2 max-h-64 overflow-auto rounded-md bg-paper p-3 font-mono text-[12px] leading-relaxed">
                {j.log.map((l, i) => <li key={i} className={cn(l.level === 'error' && 'text-danger', l.level === 'warn' && 'text-marigold-ink')}>{l.at.slice(11, 19)} {l.message}</li>)}
              </ol>
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function ExtractionLog() {
  const { data, isLoading, error, refetch } = useAdminQuery<{ id: string; provider: string; model: string | null; inputKind: string; validated: boolean; validationIssues: string[]; confidence: number | null; durationMs: number | null; error: string | null; createdAt: string; url: string | null; platform: string | null; rawOutput: unknown }[]>('/admin/extraction-logs?pageSize=50');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-60" />;
  if (!data.length) return <EmptyState title="No extractions yet" />;
  return (
    <Table head={['Input', 'Engine', 'Confidence', 'Issues', 'When']}>
      {data.map((l) => (
        <tr key={l.id}>
          <Td className="text-sm">{l.inputKind}<span className="block text-muted">{PLATFORM_LABELS[l.platform ?? ''] ?? ''}</span></Td>
          <Td className="text-sm">{l.provider}{l.model ? <span className="block text-muted">{l.model}</span> : null}{l.error ? <span className="block text-danger">{l.error}</span> : null}</Td>
          <Td>{l.confidence === null ? '—' : `${Math.round(l.confidence * 100)}%`}</Td>
          <Td className="text-sm">
            {l.validationIssues.length ? <ul className="max-w-md list-disc pl-4 text-marigold-ink">{l.validationIssues.slice(0, 4).map((x, i) => <li key={i}>{x}</li>)}</ul> : <span className="text-ok">Valid</span>}
            <details>
              <summary className="cursor-pointer text-muted">Raw output</summary>
              <pre className="max-h-64 max-w-xl overflow-auto rounded bg-paper p-2 text-[12px]">{JSON.stringify(l.rawOutput, null, 2)}</pre>
            </details>
          </Td>
          <Td className="whitespace-nowrap text-sm text-muted">{relativeTime(l.createdAt)}{l.durationMs ? <span className="block">{(l.durationMs / 1000).toFixed(1)} s</span> : null}</Td>
        </tr>
      ))}
    </Table>
  );
}

function Deliveries() {
  const { data, isLoading, error, refetch } = useAdminQuery<{ id: string; email: string; type: string; channel: string; title: string; status: string; attempts: number; lastError: string | null; scheduledFor: string; sentAt: string | null }[]>('/admin/notifications?pageSize=80', { refetchInterval: 15_000 });
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-60" />;
  if (!data.length) return <EmptyState title="No Telegram or email alerts yet">In-app notifications aren’t listed here.</EmptyState>;
  return (
    <Table head={['Alert', 'To', 'Status', 'Scheduled']}>
      {data.map((n) => (
        <tr key={n.id}>
          <Td><p className="line-clamp-1 font-medium">{n.title}</p><span className="text-sm text-muted">{n.type.replace('_', ' ')}</span></Td>
          <Td className="text-sm">{n.channel}<span className="block text-muted">{n.email}</span></Td>
          <Td><Badge tone={STATUS_TONE[n.status] ?? 'neutral'}>{n.status}</Badge>{n.lastError ? <p className="mt-1 max-w-xs text-sm text-muted">{n.lastError}</p> : null}</Td>
          <Td className="whitespace-nowrap text-sm text-muted">{new Date(n.scheduledFor).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{n.attempts > 1 ? <span className="block">{n.attempts} attempts</span> : null}</Td>
        </tr>
      ))}
    </Table>
  );
}

export function ActivityPage() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'announcements';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Activity">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setSp({ tab: t.key })} className={cn('h-8 rounded-full border px-3 text-sm', tab === t.key ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink-soft')}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'jobs' ? <Jobs /> : tab === 'extraction' ? <ExtractionLog /> : tab === 'notifications' ? <Deliveries /> : <Announcements />}
    </div>
  );
}
