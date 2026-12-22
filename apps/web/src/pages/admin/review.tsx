import { Link } from 'react-router';
import { formatIsoDate } from '@surtaal/shared';
import { Button } from '../../components/ui/button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../../components/ui/feedback';
import { api } from '../../lib/api';
import { relativeTime } from '../../lib/utils';
import { useAdminAction, useAdminQuery } from './shared';

interface CompSummary {
  id: string;
  title: string;
  status: string;
  city: string | null;
  finaleDate: string | null;
  confidence: number | null;
  posterAssetId: string | null;
}
interface Review {
  id: string;
  type: 'possible_duplicate' | 'low_confidence' | 'verification' | 'user_correction';
  similarity: number | null;
  reasons: string[];
  createdAt: string;
  competition: CompSummary | null;
  candidate: CompSummary | null;
}

const TYPE_LABEL: Record<Review['type'], string> = {
  possible_duplicate: 'Possible duplicate',
  low_confidence: 'Low-confidence extraction',
  verification: 'Needs source verification',
  user_correction: 'User correction',
};

function CompBox({ c, label }: { c: CompSummary | null; label: string }) {
  if (!c) return null;
  return (
    <div className="flex-1 rounded-[var(--radius-control)] border border-line p-3">
      <p className="text-sm text-muted">{label}</p>
      <div className="mt-1 flex gap-3">
        {c.posterAssetId ? <img src={`/api/assets/${c.posterAssetId}`} alt="" className="h-20 w-16 rounded object-cover" /> : null}
        <div>
          <Link to={`/opportunities/${c.id}`} className="font-semibold hover:text-peacock">
            {c.title}
          </Link>
          <p className="text-sm text-muted">{[c.city, c.finaleDate ? `finale ${formatIsoDate(c.finaleDate)}` : null, c.confidence !== null ? `${Math.round(c.confidence * 100)}% confidence` : null].filter(Boolean).join(', ')}</p>
          <Link to={`/admin/opportunities/${c.id}`} className="text-sm text-peacock hover:underline">
            Edit
          </Link>
        </div>
      </div>
    </div>
  );
}

function ReviewItem({ r }: { r: Review }) {
  const act = useAdminAction((action: string) => api.post(`/admin/reviews/${r.id}/resolve`, { action }), 'Review resolved');
  const actions: [string, string, 'primary' | 'secondary' | 'danger'][] =
    r.type === 'possible_duplicate'
      ? [['merge', 'Merge into existing', 'primary'], ['keep_separate', 'Keep as separate', 'secondary'], ['reject', 'Reject', 'danger']]
      : r.type === 'user_correction'
        ? [['apply', 'Apply correction', 'primary'], ['reject', 'Reject', 'secondary']]
        : [['approve', 'Mark verified', 'primary'], ['reject', 'Reject listing', 'danger'], ['dismiss', 'Dismiss', 'secondary']];
  return (
    <li className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={r.type === 'possible_duplicate' ? 'marigold' : r.type === 'user_correction' ? 'peacock' : 'neutral'}>{TYPE_LABEL[r.type]}</Badge>
        {r.similarity !== null ? <span className="text-sm text-muted">{Math.round(r.similarity * 100)}% similar</span> : null}
        <span className="text-sm text-muted">{relativeTime(r.createdAt)}</span>
      </div>
      <div className="mt-3 flex flex-col gap-3 md:flex-row">
        <CompBox c={r.competition} label={r.type === 'possible_duplicate' ? 'New listing' : 'Listing'} />
        <CompBox c={r.candidate} label="Existing listing" />
      </div>
      {r.reasons.length ? (
        <ul className="mt-3 list-disc pl-5 text-[15px] text-ink-soft">
          {r.reasons.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {actions.map(([a, label, variant]) => (
          <Button key={a} size="sm" variant={variant} loading={act.isPending && act.variables === a} disabled={act.isPending} onClick={() => act.mutate(a)}>
            {label}
          </Button>
        ))}
      </div>
    </li>
  );
}

export function ReviewPage() {
  const { data, isLoading, error, refetch } = useAdminQuery<Review[]>('/admin/reviews');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-60" />;
  if (!data?.length) return <EmptyState title="Review queue is clear">Possible duplicates, low-confidence extractions and user corrections will appear here.</EmptyState>;
  return (
    <ul className="flex flex-col gap-4">
      {data.map((r) => (
        <ReviewItem key={r.id} r={r} />
      ))}
    </ul>
  );
}
