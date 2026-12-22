import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { api } from '../../lib/api';
import { cn } from '../../lib/utils';

export const useAdminQuery = <T,>(path: string, opts: { refetchInterval?: number; enabled?: boolean } = {}) => useQuery({ queryKey: ['admin', path], queryFn: () => api.get<T>(path), ...opts });

/** Mutation that refreshes all admin + feed queries and toasts on success/error. */
export function useAdminAction<TInput = void>(fn: (input: TInput) => Promise<unknown>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (success) toast.success(success);
      void qc.invalidateQueries({ queryKey: ['admin'] });
      void qc.invalidateQueries({ queryKey: ['opportunities'] });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface', className)}>
      <table className="w-full min-w-[640px] text-left text-[15px]">
        <thead className="border-b border-line bg-paper text-sm text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn('px-4 py-3 align-top', className)}>{children}</td>;

