import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, CircleAlert, FileImage, Info, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '../components/layout/app-shell';
import { Button } from '../components/ui/button';
import { Badge, EmptyState, ErrorState, Skeleton } from '../components/ui/feedback';
import { Field, Input, Textarea } from '../components/ui/form';
import { useConfig, useSubmissions, useSubmit } from '../lib/queries';
import type { Submission } from '../lib/types';
import { cn, PLATFORM_LABELS, relativeTime } from '../lib/utils';

const MAX_MB = 10;
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';

function StatusLine({ s }: { s: Submission }) {
  if (s.status === 'pending' || s.status === 'processing')
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Reading the announcement…
      </span>
    );
  if (s.status === 'linked')
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-ok">
        <CheckCircle2 className="size-4" aria-hidden /> {s.statusDetail}
      </span>
    );
  if (s.status === 'not_relevant')
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-muted">
        <Info className="size-4" aria-hidden /> Not a singing opportunity: {s.statusDetail}
      </span>
    );
  return (
    <span className={cn('inline-flex items-start gap-1.5 text-sm', s.status === 'failed' ? 'text-danger' : 'text-marigold-ink')}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {s.statusDetail}
    </span>
  );
}

export function SubmitPage() {
  const { data: config } = useConfig();
  const submissions = useSubmissions();
  const submit = useSubmit();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const isSocial = /instagram\.com|facebook\.com|fb\.watch/i.test(url);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) return toast.error(`That file is over ${MAX_MB} MB. Try a screenshot instead.`);
    setFile(f);
    setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const form = new FormData();
    if (file) form.append('file', file);
    if (url.trim()) form.append('url', url.trim());
    if (text.trim()) form.append('text', text.trim());
    submit.mutate(form, {
      onSuccess: (r) => {
        toast.success(r.duplicate ? 'Already submitted — see it below' : 'Submitted. Reading it now.');
        setFile(null);
        setPreview(null);
        setUrl('');
        setText('');
      },
    });
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <div>
        <PageHeader title="Submit an opportunity" description="Found a poster on Instagram, WhatsApp or a notice board? Add it here and we’ll read the details, check for duplicates and track the deadline." />
        <form onSubmit={onSubmit} className="flex flex-col gap-5 rounded-[var(--radius-card)] border border-line bg-surface p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn('relative flex min-h-48 flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed px-4 py-6 text-center', dragging ? 'border-peacock bg-peacock-wash' : 'border-line-strong bg-paper')}
          >
            {file ? (
              <div className="flex items-center gap-4">
                {preview ? <img src={preview} alt="Selected poster" className="h-32 rounded-md border border-line object-contain" /> : <FileImage className="size-10 text-faint" aria-hidden />}
                <div className="text-left">
                  <p className="font-medium">{file.name}</p>
                  <p className="text-sm text-muted">{(file.size / 1024 / 1024).toFixed(1)} MB</p>
                  <Button type="button" variant="link" onClick={() => { setFile(null); setPreview(null); }}>
                    <X aria-hidden /> Remove
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Upload className="size-7 text-faint" aria-hidden />
                <p className="font-medium">Drop a poster, screenshot or PDF</p>
                <p className="text-sm text-muted">JPG, PNG, WebP or PDF up to {MAX_MB} MB</p>
                <Button type="button" variant="secondary" size="sm" onClick={() => fileInput.current?.click()}>
                  Choose file
                </Button>
              </>
            )}
            <input ref={fileInput} type="file" accept={ACCEPT} className="sr-only" aria-label="Poster file" onChange={(e) => pick(e.target.files?.[0])} />
          </div>

          <Field label="Link (optional)" hint={isSocial ? 'We can’t open Instagram or Facebook posts ourselves — add a screenshot above. The link is kept as the original source.' : 'Website, Instagram, YouTube or event page'}>
            {(id, desc) => <Input id={id} type="url" inputMode="url" placeholder="https://" aria-describedby={desc} value={url} onChange={(e) => setUrl(e.target.value)} />}
          </Field>
          <Field label="Caption or details (optional)" hint="Paste the post caption or any message text. Hindi, Marathi and English are all fine.">
            {(id, desc) => <Textarea id={id} aria-describedby={desc} value={text} onChange={(e) => setText(e.target.value)} rows={4} />}
          </Field>
          {submit.error ? <p role="alert" className="text-sm text-danger">{submit.error.message}</p> : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {config?.integrations.gemini ? 'Posters are read with AI vision.' : config?.integrations.ocr ? 'Posters are read with OCR (AI vision not configured).' : 'Poster reading needs AI or OCR on the server; text and links still work.'}
            </p>
            <Button type="submit" loading={submit.isPending} disabled={!file && !url.trim() && !text.trim()}>
              Submit
            </Button>
          </div>
        </form>
        {config?.telegramBotUsername ? (
          <p className="mt-4 text-[15px] text-muted">
            Faster on your phone: forward posts to{' '}
            <a href={`https://t.me/${config.telegramBotUsername}`} target="_blank" rel="noreferrer" className="text-peacock hover:underline">
              @{config.telegramBotUsername}
            </a>{' '}
            on Telegram.
          </p>
        ) : null}
      </div>

      <section aria-label="Your submissions">
        <h2 className="mb-3 text-lg font-semibold lg:mt-[88px]">Your submissions</h2>
        {submissions.error ? (
          <ErrorState error={submissions.error} onRetry={() => submissions.refetch()} />
        ) : submissions.isLoading ? (
          <Skeleton className="h-40" />
        ) : !submissions.data?.length ? (
          <EmptyState title="No submissions yet">Your submitted posters and links will show here with what we found.</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {submissions.data.map((s) => (
              <li key={s.id} className="flex gap-3 rounded-[var(--radius-card)] border border-line bg-surface p-3">
                <div className="h-16 w-12 shrink-0 overflow-hidden rounded-md border border-line bg-paper">
                  {s.posterUrl ? <img src={s.posterUrl} alt="" className="h-full w-full object-cover" /> : <FileImage className="m-auto mt-5 size-5 text-faint" aria-hidden />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Badge>{PLATFORM_LABELS[s.platform] ?? s.platform}</Badge>
                    <span className="text-[13px] text-muted">{relativeTime(s.submittedAt)}</span>
                  </div>
                  <p className="mt-1 line-clamp-1 text-sm">{s.url ?? s.text ?? 'Poster'}</p>
                  <StatusLine s={s} />
                  {s.competitionId && s.status !== 'failed' ? (
                    <Link to={`/opportunities/${s.competitionId}`} className="mt-1 block text-sm text-peacock hover:underline">
                      View opportunity
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
