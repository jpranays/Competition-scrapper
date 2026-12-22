import { EyeOff, Share2, Star } from 'lucide-react';
import { toast } from 'sonner';
import { PARTICIPATION_STATUS_LABELS, PARTICIPATION_STATUSES, type ParticipationStatus } from '@surtaal/shared';
import { useTracking } from '../../lib/queries';
import { cn } from '../../lib/utils';
import { Button } from '../ui/button';
import { Select } from '../ui/form';

export function SaveButton({ id, saved, size = 'sm', className }: { id: string; saved: boolean; size?: 'sm' | 'lg' | 'icon'; className?: string }) {
  const m = useTracking(id);
  return (
    <Button
      variant={size === 'lg' ? 'secondary' : 'ghost'}
      size={size}
      aria-pressed={saved}
      aria-label={saved ? 'Remove from saved' : 'Save'}
      loading={m.isPending}
      onClick={(e) => {
        e.preventDefault();
        m.mutate({ saved: !saved }, { onSuccess: () => toast.success(saved ? 'Removed from saved' : 'Saved — we’ll remind you before the deadline') });
      }}
      className={cn(saved && size !== 'lg' && 'text-marigold-ink', className)}
    >
      <Star className={cn('!size-5', saved && 'fill-marigold text-marigold')} aria-hidden />
      {size !== 'icon' ? (saved ? 'Saved' : 'Save') : null}
    </Button>
  );
}

export function StatusSelect({ id, status, className }: { id: string; status: ParticipationStatus; className?: string }) {
  const m = useTracking(id);
  return (
    <Select
      aria-label="My status"
      value={status}
      disabled={m.isPending}
      className={cn('h-10 w-auto min-w-44', className)}
      onChange={(e) => {
        const next = e.target.value as ParticipationStatus;
        m.mutate({ status: next }, { onSuccess: () => toast.success(`Marked as ${PARTICIPATION_STATUS_LABELS[next].toLowerCase()}`) });
      }}
    >
      {PARTICIPATION_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s === 'none' ? 'Not entered yet' : PARTICIPATION_STATUS_LABELS[s]}
        </option>
      ))}
    </Select>
  );
}

export function HideButton({ id, hidden }: { id: string; hidden: boolean }) {
  const m = useTracking(id);
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={m.isPending}
      onClick={() => m.mutate({ hidden: !hidden }, { onSuccess: () => toast(hidden ? 'Shown in your feed again' : 'Hidden from your feed') })}
    >
      <EyeOff aria-hidden />
      {hidden ? 'Unhide' : 'Not for me'}
    </Button>
  );
}

export function ShareButton({ title, path }: { title: string; path: string }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={async () => {
        const url = `${window.location.origin}${path}`;
        if (navigator.share) {
          await navigator.share({ title, url }).catch(() => undefined);
        } else {
          await navigator.clipboard.writeText(`${title} — ${url}`);
          toast.success('Link copied');
        }
      }}
    >
      <Share2 aria-hidden /> Share
    </Button>
  );
}
