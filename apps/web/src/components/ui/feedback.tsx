import { AlertTriangle, Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Button } from './button';

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded-md bg-ink/[0.06]', className)} />;
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 text-muted">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span className="text-sm">{label}</span>
    </div>
  );
}

export function EmptyState({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[var(--radius-card)] border border-dashed border-line-strong bg-surface/60 px-6 py-10">
      {icon ? <div className="text-faint">{icon}</div> : null}
      <h3 className="text-lg font-semibold">{title}</h3>
      {children ? <div className="max-w-prose text-[15px] text-muted">{children}</div> : null}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <div role="alert" className="flex items-start gap-3 rounded-[var(--radius-card)] border border-danger/30 bg-danger-wash px-4 py-3 text-danger">
      <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div className="flex-1 text-[15px]">
        <p className="font-medium">Couldn’t load this</p>
        <p className="text-sm opacity-90">{message}</p>
      </div>
      {onRetry ? (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function Badge({ tone = 'neutral', children, className, title }: { tone?: 'neutral' | 'peacock' | 'marigold' | 'danger' | 'ok'; children: ReactNode; className?: string; title?: string }) {
  const tones = {
    neutral: 'bg-ink/[0.06] text-ink-soft',
    peacock: 'bg-peacock-wash text-peacock-deep',
    marigold: 'bg-marigold-wash text-marigold-ink',
    danger: 'bg-danger-wash text-danger',
    ok: 'bg-ok-wash text-ok',
  };
  return (
    <span title={title} className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[13px] font-medium leading-5 [&_svg]:size-3.5', tones[tone], className)}>
      {children}
    </span>
  );
}
