import { Button } from '../../components/ui/button';
import { Badge, ErrorState, Skeleton } from '../../components/ui/feedback';
import { api } from '../../lib/api';
import { useSession } from '../../lib/auth';
import { relativeTime } from '../../lib/utils';
import { Table, Td, useAdminAction, useAdminQuery } from './shared';

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  role: 'user' | 'admin';
  telegramLinked: boolean;
  disabledAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export function UsersPage() {
  const { data: session } = useSession();
  const { data, isLoading, error, refetch } = useAdminQuery<UserRow[]>('/admin/users');
  const update = useAdminAction(({ id, patch }: { id: string; patch: { role?: string; disabled?: boolean } }) => api.patch(`/admin/users/${id}`, patch), 'User updated');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-60" />;
  return (
    <Table head={['User', 'Role', 'Telegram', 'Last sign-in', '']}>
      {data.map((u) => {
        const self = u.id === session?.user?.id;
        return (
          <tr key={u.id} className={u.disabledAt ? 'opacity-60' : undefined}>
            <Td><p className="font-medium">{u.displayName}</p><p className="text-sm text-muted">{u.email}</p></Td>
            <Td><Badge tone={u.role === 'admin' ? 'peacock' : 'neutral'}>{u.role}</Badge>{u.disabledAt ? <Badge tone="danger" className="ml-1">disabled</Badge> : null}</Td>
            <Td>{u.telegramLinked ? 'Connected' : '—'}</Td>
            <Td className="text-sm text-muted">{u.lastLoginAt ? relativeTime(u.lastLoginAt) : `joined ${relativeTime(u.createdAt)}`}</Td>
            <Td className="whitespace-nowrap">
              {!self ? (
                <>
                  <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u.id, patch: { role: u.role === 'admin' ? 'user' : 'admin' } })}>
                    {u.role === 'admin' ? 'Remove admin' : 'Make admin'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => update.mutate({ id: u.id, patch: { disabled: !u.disabledAt } })}>
                    {u.disabledAt ? 'Enable' : 'Disable'}
                  </Button>
                </>
              ) : <span className="text-sm text-muted">You</span>}
            </Td>
          </tr>
        );
      })}
    </Table>
  );
}
