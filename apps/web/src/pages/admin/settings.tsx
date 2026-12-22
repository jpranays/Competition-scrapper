import { useEffect, useState } from 'react';
import { GEO_SCOPES, type AppSettings } from '@surtaal/shared';
import { Button } from '../../components/ui/button';
import { ErrorState, Skeleton } from '../../components/ui/feedback';
import { ChipGroup, Field, Input, Select } from '../../components/ui/form';
import { api } from '../../lib/api';
import { useAdminAction, useAdminQuery } from './shared';

const FREQ: Record<AppSettings['discoveryFrequency'], string> = {
  every_3_hours: 'Every 3 hours',
  every_6_hours: 'Every 6 hours',
  every_12_hours: 'Twice a day',
  daily: 'Daily (6:17 am IST)',
  weekly: 'Weekly (Mondays)',
  off: 'Off — manual runs only',
};
const GEO: Record<(typeof GEO_SCOPES)[number], string> = { pune: 'Pune', mumbai: 'Mumbai', maharashtra: 'Maharashtra', all_india: 'All India', online: 'Online (India)', international_online: 'International online' };

export function AdminSettingsPage() {
  const { data, isLoading, error, refetch } = useAdminQuery<AppSettings>('/admin/settings');
  const [f, setF] = useState<AppSettings | null>(null);
  useEffect(() => {
    if (data) setF(data);
  }, [data]);
  const save = useAdminAction((s: AppSettings) => api.put('/admin/settings', s), 'Settings saved');
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !f) return <Skeleton className="h-80" />;
  return (
    <form
      className="flex max-w-2xl flex-col gap-5 rounded-[var(--radius-card)] border border-line bg-surface p-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(f);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Product name">{(id) => <Input id={id} value={f.brandName} onChange={(e) => setF({ ...f, brandName: e.target.value })} />}</Field>
        <Field label="Tagline">{(id) => <Input id={id} value={f.brandTagline} onChange={(e) => setF({ ...f, brandTagline: e.target.value })} />}</Field>
      </div>
      <Field label="Automatic discovery">
        {(id) => (
          <Select id={id} value={f.discoveryFrequency} onChange={(e) => setF({ ...f, discoveryFrequency: e.target.value as AppSettings['discoveryFrequency'] })}>
            {Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}
      </Field>
      <ChipGroup label="Search coverage" options={GEO_SCOPES.map((g) => ({ value: g, label: GEO[g] }))} value={f.geoScopes} onChange={(v) => setF({ ...f, geoScopes: v.length ? v : f.geoScopes })} />
      <Field label="Search queries per run" hint="Higher finds more but uses more API quota.">
        {(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={200} value={f.maxQueriesPerRun} onChange={(e) => setF({ ...f, maxQueriesPerRun: Number(e.target.value) })} className="max-w-32" />}
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={`Auto-merge duplicates at ${Math.round(f.autoMergeThreshold * 100)}% similarity`}>
          {(id) => <input id={id} type="range" min={0.6} max={1} step={0.05} value={f.autoMergeThreshold} onChange={(e) => setF({ ...f, autoMergeThreshold: Number(e.target.value) })} className="accent-peacock" />}
        </Field>
        <Field label={`Send to review from ${Math.round(f.reviewThreshold * 100)}%`}>
          {(id) => <input id={id} type="range" min={0.3} max={0.8} step={0.05} value={f.reviewThreshold} onChange={(e) => setF({ ...f, reviewThreshold: Number(e.target.value) })} className="accent-peacock" />}
        </Field>
      </div>
      <Button type="submit" loading={save.isPending} className="self-start">Save settings</Button>
    </form>
  );
}
