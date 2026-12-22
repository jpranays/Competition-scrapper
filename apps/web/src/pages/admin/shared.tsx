import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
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

/** A table on wide screens; on a phone each row becomes a card with its column names beside the values. */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  const body = useRef<HTMLTableSectionElement>(null);
  useLayoutEffect(() => {
    for (const row of body.current?.rows ?? []) {
      [...row.cells].forEach((cell, i) => {
        const label = typeof head[i] === 'string' ? (head[i] as string) : '';
        if (cell.dataset.label !== label) cell.dataset.label = label;
      });
    }
  });
  return (
    <div className={cn('sm:overflow-x-auto sm:rounded-[var(--radius-card)] sm:bg-surface', className)}>
      <table className="stack-table w-full text-left text-[15px] sm:min-w-[640px]">
        <thead className="border-b border-line text-sm text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body} className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className }: { children?: ReactNode; className?: string }) => <td className={cn('px-4 py-3.5 align-top', className)}>{children}</td>;
