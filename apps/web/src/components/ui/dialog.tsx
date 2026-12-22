import { Dialog as RDialog } from 'radix-ui';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

export function Dialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; children: ReactNode }) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-stage/60 data-[state=open]:animate-[fade_120ms_ease-out]" />
        <RDialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-[22px] bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] data-[state=open]:animate-[sheet_200ms_ease-out] sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[min(600px,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[18px] sm:p-7 sm:data-[state=open]:animate-[fade_120ms_ease-out]">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <RDialog.Title className="text-xl font-semibold">{title}</RDialog.Title>
              {description ? <RDialog.Description className="mt-1 text-[15px] text-muted">{description}</RDialog.Description> : <RDialog.Description className="sr-only">{title}</RDialog.Description>}
            </div>
            <RDialog.Close className="-mr-1 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label="Close">
              <X className="size-5" />
            </RDialog.Close>
          </div>
          {children}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
