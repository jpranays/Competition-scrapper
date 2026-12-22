import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import { COMPETITION_STATUSES, formatIsoDate } from '@surtaal/shared';
import { Button } from '../../components/ui/button';
import { Badge, ErrorState, Skeleton } from '../../components/ui/feedback';
import { Input, Select } from '../../components/ui/form';
import { toQuery } from '../../lib/api';
import { Table, Td, useAdminQuery } from './shared';

interface Row {
  id: string;
  title: string;
  organizer: string | null;
  city: string | null;
  status: string;
  verificationStatus: string;
  confidence: number | null;
  deadline: string | null;
  finaleDate: string | null;
  sources: number;
}

export function CompetitionsPage() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const status = sp.get('status') ?? '';
  const page = Number(sp.get('page') ?? 1);
  const { data, isLoading, error, refetch } = useAdminQuery<{ items: Row[]; total: number; pageSize: number }>(`/admin/competitions${toQuery({ q: sp.get('q'), status, page })}`);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <form
          className="min-w-60 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setSp(q ? { q, ...(status ? { status } : {}) } : status ? { status } : {});
          }}
        >
          <Input type="search" aria-label="Search listings" placeholder="Search title, organiser, city" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <Select aria-label="Status" value={status} className="w-auto" onChange={(e) => setSp(e.target.value ? { status: e.target.value } : {})}>
          <option value="">All (except merged)</option>
          {COMPETITION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace('_', ' ')}
            </option>
          ))}
        </Select>
        <Button asChild>
          <Link to="/admin/opportunities/new">
            <Plus aria-hidden /> Add manually
          </Link>
        </Button>
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <Skeleton className="h-80" />
      ) : (
        <>
          <Table head={['Listing', 'Status', 'Deadline', 'Finale', 'Confidence', 'Sources']}>
            {data.items.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link to={`/admin/opportunities/${r.id}`} className="font-medium hover:text-peacock">
                    {r.title}
                  </Link>
                  <p className="text-sm text-muted">{[r.organizer, r.city].filter(Boolean).join(', ') || '—'}</p>
                </Td>
                <Td>
                  <Badge tone={r.status === 'verified' ? 'ok' : r.status === 'rejected' ? 'danger' : r.status === 'under_review' ? 'marigold' : 'neutral'}>{r.status.replace('_', ' ')}</Badge>
                </Td>
                <Td className="whitespace-nowrap">{formatIsoDate(r.deadline) ?? '—'}</Td>
                <Td className="whitespace-nowrap">{formatIsoDate(r.finaleDate) ?? '—'}</Td>
                <Td>{r.confidence === null ? '—' : `${Math.round(r.confidence * 100)}%`}</Td>
                <Td>{r.sources}</Td>
              </tr>
            ))}
          </Table>
          <div className="flex items-center justify-between text-sm text-muted">
            <span>{data.total} listings</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setSp({ ...Object.fromEntries(sp), page: String(page - 1) })}>
                Previous
              </Button>
              <Button size="sm" variant="secondary" disabled={page * data.pageSize >= data.total} onClick={() => setSp({ ...Object.fromEntries(sp), page: String(page + 1) })}>
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
