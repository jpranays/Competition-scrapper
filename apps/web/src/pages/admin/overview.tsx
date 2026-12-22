import { Link } from 'react-router';
import { CheckCircle2, CircleDashed, Play } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ErrorState, Skeleton } from '../../components/ui/feedback';
import { api } from '../../lib/api';
import { relativeTime } from '../../lib/utils';
import { useAdminAction, useAdminQuery } from './shared';

interface Overview {
  counts: Record<string, number>;
  integrations: Record<string, boolean>;
  queues: { name: string; queued: number; active: number; failed: number }[];
  lastDiscovery: { status: string; startedAt: string; candidatesFound: number; newAnnouncements: number } | null;
}

const COUNT_LABELS: [string, string, string][] = [
  ['openReviews', 'open reviews', '/admin/review'],
  ['unverified', 'unverified listings', '/admin/opportunities?status=discovered'],
  ['activeCompetitions', 'active listings', '/admin/opportunities'],
  ['pendingAnnouncements', 'items being processed', '/admin/activity'],
  ['failedAnnouncements24h', 'failed extractions (24 h)', '/admin/activity'],
  ['unhealthySources', 'unhealthy sources', '/admin/sources'],
  ['sentNotifications24h', 'alerts sent (24 h)', '/admin/activity?tab=notifications'],
  ['failedNotifications24h', 'failed alerts (24 h)', '/admin/activity?tab=notifications'],
];

const INTEGRATIONS: [string, string, string][] = [
  ['gemini', 'Gemini (poster vision + extraction)', 'GEMINI_API_KEY'],
  ['ocr', 'OCR fallback (tesseract)', 'OCR_ENABLED=true'],
  ['telegram', 'Telegram bot', 'TELEGRAM_BOT_TOKEN'],
  ['email', 'Email (SMTP)', 'SMTP_HOST + EMAIL_FROM'],
  ['braveSearch', 'Brave web search', 'BRAVE_SEARCH_API_KEY'],
  ['serpApi', 'Google results via SerpApi', 'SERPAPI_API_KEY'],
  ['serper', 'Google results via Serper', 'SERPER_API_KEY'],
  ['tavily', 'Tavily web search', 'TAVILY_API_KEY'],
  ['exa', 'Exa search by meaning', 'EXA_API_KEY'],
  ['youtube', 'YouTube Data API', 'YOUTUBE_API_KEY'],
];

export function OverviewPage() {
  const { data, isLoading, error, refetch } = useAdminQuery<Overview>('/admin/overview', { refetchInterval: 15_000 });
  const run = useAdminAction(() => api.post('/admin/discovery/run', {}), 'Discovery run queued');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-80" />;
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-2 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface sm:grid-cols-4">
        {COUNT_LABELS.map(([k, label, to]) => (
          <Link key={k} to={to} className="flex flex-col gap-1 border-b border-r border-line px-4 py-4 hover:bg-paper">
            <dd className={`numeral text-[34px] ${(k.startsWith('failed') || k === 'unhealthySources') && data.counts[k] ? 'text-danger' : ''}`}>{data.counts[k] ?? 0}</dd>
            <dt className="text-sm text-muted">{label}</dt>
          </Link>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">Discovery</h2>
            <Button size="sm" onClick={() => run.mutate()} loading={run.isPending}>
              <Play aria-hidden /> Run now
            </Button>
          </div>
          {data.lastDiscovery ? (
            <p className="mt-3 text-[15px]">
              Last run {relativeTime(data.lastDiscovery.startedAt)}: <strong>{data.lastDiscovery.status}</strong>, {data.lastDiscovery.candidatesFound} candidates, {data.lastDiscovery.newAnnouncements} new.
            </p>
          ) : (
            <p className="mt-3 text-[15px] text-muted">No discovery run yet.</p>
          )}
          {data.queues.length ? (
            <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {data.queues.map((q) => (
                <li key={q.name} className="rounded-md bg-paper px-3 py-2">
                  <span className="font-medium">{q.name}</span>
                  <span className="block text-muted">
                    {q.queued} queued, {q.active} active{q.failed ? <span className="text-danger">, {q.failed} failed</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <h2 className="text-lg font-semibold">Integrations</h2>
          <p className="text-sm text-muted">Only connected integrations are used. Others need the setting shown.</p>
          <ul className="mt-3 flex flex-col gap-2">
            {INTEGRATIONS.map(([k, label, env]) => (
              <li key={k} className="flex items-center justify-between gap-3 text-[15px]">
                <span className="inline-flex items-center gap-2">
                  {data.integrations[k] ? <CheckCircle2 className="size-4 text-ok" aria-label="Connected" /> : <CircleDashed className="size-4 text-faint" aria-label="Not connected" />}
                  {label}
                </span>
                {data.integrations[k] ? <span className="text-sm text-ok">Connected</span> : <code className="rounded bg-paper px-1.5 text-[13px] text-muted">{env}</code>}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
