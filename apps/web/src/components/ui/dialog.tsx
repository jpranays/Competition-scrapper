import { Dialog as RDialog } from 'radix-ui';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-ink/40 data-[state=open]:animate-[fade_120ms_ease-out]" />
        <RDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[min(560px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[14px] bg-surface p-6 shadow-[0_20px_60px_-15px_rgba(22,33,62,0.35)]">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <RDialog.Title className="text-xl font-semibold">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-1 text-[15px] text-muted">{description}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close className="rounded-md p-1 text-muted hover:bg-ink/5" aria-label="Close">
              <X className="size-5" />
            </RDialog.Close>
          </div>
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
