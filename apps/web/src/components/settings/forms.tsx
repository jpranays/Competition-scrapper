import { useState } from 'react';
import { toast } from 'sonner';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { INDIAN_CITIES, INDIAN_STATES, PARTICIPATION_TYPES, SINGING_STYLE_LABELS, SINGING_STYLES, type NotificationPreferencesInput, type PreferencesInput, type ProfileInput } from '@surtaal/shared';
import { api } from '../../lib/api';
import { qk, useUpdateNotificationPrefs, useUpdatePreferences, useUpdateProfile } from '../../lib/queries';
import type { ProfileBundle } from '../../lib/types';
import { Button } from '../ui/button';
import { Badge } from '../ui/feedback';
import { Checkbox, ChipGroup, Field, Input, Select, Switch, Textarea } from '../ui/form';

const Card = ({ children }: { children: React.ReactNode }) => <div className="flex max-w-2xl flex-col gap-6 sm:rounded-[18px] sm:bg-surface sm:p-8">{children}</div>;

export function ProfileForm({ data }: { data: ProfileBundle }) {
  const p = data.profile;
  const [f, setF] = useState<ProfileInput>({ displayName: p.displayName, birthDate: p.birthDate, city: p.city, state: p.state, experienceLevel: p.experienceLevel, isStudent: p.isStudent, gender: p.gender, bio: p.bio });
  const m = useUpdateProfile();
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(f, { onSuccess: () => toast.success('Profile saved') }); }}>
      <Card>
        <p className="text-[15px] text-muted">Only used to check eligibility and rank matches. Everything except your name is optional.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Name">{(id) => <Input id={id} required value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />}</Field>
          <Field label="Date of birth" hint="For age limits">{(id, d) => <Input id={id} type="date" aria-describedby={d} value={f.birthDate ?? ''} onChange={(e) => setF({ ...f, birthDate: e.target.value || null })} />}</Field>
          <Field label="City">
            {(id) => (
              <>
                <Input id={id} list="cities" value={f.city ?? ''} onChange={(e) => setF({ ...f, city: e.target.value || null })} />
                <datalist id="cities">{INDIAN_CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
              </>
            )}
          </Field>
          <Field label="State">
            {(id) => (
              <Select id={id} value={f.state ?? ''} onChange={(e) => setF({ ...f, state: e.target.value || null })}>
                <option value="">Not set</option>
                {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Experience">
            {(id) => (
              <Select id={id} value={f.experienceLevel ?? ''} onChange={(e) => setF({ ...f, experienceLevel: (e.target.value || null) as ProfileInput['experienceLevel'] })}>
                <option value="">Not set</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="professional">Professional</option>
              </Select>
            )}
          </Field>
          <Field label="Gender" hint="Only used when a competition is explicitly restricted">
            {(id, d) => (
              <Select id={id} aria-describedby={d} value={f.gender ?? ''} onChange={(e) => setF({ ...f, gender: (e.target.value || null) as ProfileInput['gender'] })}>
                <option value="">Prefer not to say</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </Select>
            )}
          </Field>
        </div>
        <Field label="Are you a student?">
          {(id) => (
            <Select id={id} value={f.isStudent === null ? '' : String(f.isStudent)} onChange={(e) => setF({ ...f, isStudent: e.target.value === '' ? null : e.target.value === 'true' })} className="max-w-56">
              <option value="">Not set</option>
              <option value="true">Yes</option>
              <option value="false">No</option>
            </Select>
          )}
        </Field>
        <Field label="About your singing (optional)">{(id) => <Textarea id={id} value={f.bio ?? ''} onChange={(e) => setF({ ...f, bio: e.target.value || null })} />}</Field>
        {m.error ? <p className="text-sm text-danger">{m.error.message}</p> : null}
        <Button type="submit" size="lg" loading={m.isPending} className="w-full sm:w-auto sm:self-start">Save profile</Button>
      </Card>
    </form>
  );
}

function AddCity({ onAdd }: { onAdd: (city: string) => void }) {
  const [v, setV] = useState('');
  const add = () => {
    const c = v.trim().replace(/\b\w/g, (m) => m.toUpperCase());
    if (c.length >= 2) onAdd(c);
    setV('');
  };
  return (
    <div className="flex max-w-sm gap-2">
      <Input
        aria-label="Add another city"
        placeholder="Add another city"
        list="cities-all"
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add();
          }
        }}
        className="h-11"
      />
      <datalist id="cities-all">{INDIAN_CITIES.map((c) => <option key={c.name} value={c.name} />)}</datalist>
      <Button type="button" variant="secondary" onClick={add} disabled={v.trim().length < 2}>Add</Button>
    </div>
  );
}

const CITY_SUGGESTIONS = ['Pune', 'Mumbai', 'Nashik', 'Nagpur', 'Delhi', 'Bengaluru', 'Hyderabad', 'Kolkata', 'Chennai'];

export function PreferencesForm({ data }: { data: ProfileBundle }) {
  const [f, setF] = useState<PreferencesInput>(data.preferences);
  const m = useUpdatePreferences();
  const set = (patch: Partial<PreferencesInput>) => setF({ ...f, ...patch });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(f, { onSuccess: () => toast.success('Preferences saved — matches updated') }); }}>
      <Card>
        <div className="flex flex-col gap-2">
          <ChipGroup label="Preferred cities" options={[...new Set([...CITY_SUGGESTIONS, ...f.preferredCities])].map((c) => ({ value: c, label: c }))} value={f.preferredCities} onChange={(v) => set({ preferredCities: v })} />
          <AddCity onAdd={(c) => !f.preferredCities.includes(c) && set({ preferredCities: [...f.preferredCities, c] })} />
        </div>
        <ChipGroup label="Preferred states" options={['Maharashtra', 'Karnataka', 'Gujarat', 'Goa', 'Delhi', 'Madhya Pradesh', ...f.preferredStates.filter((s) => !['Maharashtra', 'Karnataka', 'Gujarat', 'Goa', 'Delhi', 'Madhya Pradesh'].includes(s))].map((c) => ({ value: c, label: c }))} value={f.preferredStates} onChange={(v) => set({ preferredStates: v })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Checkbox checked={f.allIndia} onCheckedChange={(v) => set({ allIndia: v })} label="Show opportunities from all over India" />
          <Checkbox checked={f.willingToTravel} onCheckedChange={(v) => set({ willingToTravel: v })} label="I’m willing to travel for auditions" />
          <Checkbox checked={f.onlineOnly} onCheckedChange={(v) => set({ onlineOnly: v })} label="Online competitions only" />
          <Checkbox checked={f.includeInternationalOnline} onCheckedChange={(v) => set({ includeInternationalOnline: v })} label="Include international online contests" />
        </div>
        <hr className="border-line" />
        <Checkbox checked={f.allStyles} onCheckedChange={(v) => set({ allStyles: v })} label="Any singing style" description="Turn off to choose the styles you sing" />
        {!f.allStyles ? (
          <ChipGroup label="Styles I sing" options={SINGING_STYLES.filter((s) => s !== 'other').map((s) => ({ value: s, label: SINGING_STYLE_LABELS[s] }))} value={f.styles} onChange={(v) => set({ styles: v })} />
        ) : null}
        <ChipGroup label="I perform" options={PARTICIPATION_TYPES.map((p) => ({ value: p, label: p === 'solo' ? 'Solo' : p === 'duet' ? 'Duet' : 'Group' }))} value={f.participationTypes} onChange={(v) => set({ participationTypes: v })} />
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Entry fees">
            {(id) => (
              <Select id={id} value={f.feePreference} onChange={(e) => set({ feePreference: e.target.value as PreferencesInput['feePreference'] })}>
                <option value="any">Free or paid</option>
                <option value="free_only">Prefer free</option>
              </Select>
            )}
          </Field>
          <Field label="Auditions">
            {(id) => (
              <Select id={id} value={f.auditionMode} onChange={(e) => set({ auditionMode: e.target.value as PreferencesInput['auditionMode'] })}>
                <option value="any">Online or offline</option>
                <option value="online">Prefer online</option>
                <option value="offline">Prefer in person</option>
              </Select>
            )}
          </Field>
          <Field label="Minimum prize pool (₹)">{(id) => <Input id={id} type="number" min={0} step={1000} value={f.minPrizeInr ?? ''} onChange={(e) => set({ minPrizeInr: e.target.value ? Number(e.target.value) : null })} />}</Field>
        </div>
        {m.error ? <p className="text-sm text-danger">{m.error.message}</p> : null}
        <Button type="submit" size="lg" loading={m.isPending} className="w-full sm:w-auto sm:self-start">Save preferences</Button>
      </Card>
    </form>
  );
}

export function NotificationsForm({ data }: { data: ProfileBundle }) {
  const [f, setF] = useState<NotificationPreferencesInput>(data.notifications);
  const m = useUpdateNotificationPrefs();
  const set = (patch: Partial<NotificationPreferencesInput>) => setF({ ...f, ...patch });
  const toggleDay = (d: number) => set({ reminderDays: f.reminderDays.includes(d) ? f.reminderDays.filter((x) => x !== d) : [...f.reminderDays, d] });
  return (
    <form onSubmit={(e) => { e.preventDefault(); m.mutate(f, { onSuccess: () => toast.success('Notification settings saved') }); }}>
      <Card>
        <div className="divide-y divide-line">
          <Switch checked={f.telegramEnabled} onCheckedChange={(v) => set({ telegramEnabled: v })} label="Telegram" description={data.telegram.linked ? 'Connected' : 'Connect Telegram below to receive these'} disabled={!data.telegram.available} />
          <Switch checked={f.emailEnabled} onCheckedChange={(v) => set({ emailEnabled: v })} label={`Email (${data.profile.email})`} description={data.emailAvailable ? undefined : 'Email isn’t configured on this server yet'} disabled={!data.emailAvailable} />
          <Switch checked={f.notifyNewMatches} onCheckedChange={(v) => set({ notifyNewMatches: v })} label="New matching opportunities" description="As soon as one is discovered" />
          <Switch checked={f.notifyUpdates} onCheckedChange={(v) => set({ notifyUpdates: v })} label="Changes to saved opportunities" description="New dates, venue or registration link" />
          <Switch checked={f.auditionDayReminder} onCheckedChange={(v) => set({ auditionDayReminder: v })} label="Audition-day reminder" description="For competitions you’ve applied to" />
          <Switch checked={f.remindForStrongMatches} onCheckedChange={(v) => set({ remindForStrongMatches: v })} label="Deadline reminders for strong matches I haven’t saved" />
        </div>
        <Field label={`Only alert me about matches of at least ${f.minMatchScore}%`}>
          {(id) => <input id={id} type="range" min={30} max={95} step={5} value={f.minMatchScore} onChange={(e) => set({ minMatchScore: Number(e.target.value) })} className="max-w-sm accent-leaf" />}
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-ink-soft">Remind me before registration closes</legend>
          <div className="flex flex-wrap gap-4">
            {[14, 7, 3, 1, 0].map((d) => (
              <Checkbox key={d} checked={f.reminderDays.includes(d)} onCheckedChange={() => toggleDay(d)} label={d === 0 ? 'On the day' : `${d} day${d === 1 ? '' : 's'} before`} />
            ))}
          </div>
        </fieldset>
        {m.error ? <p className="text-sm text-danger">{m.error.message}</p> : null}
        <Button type="submit" size="lg" loading={m.isPending} className="w-full sm:w-auto sm:self-start">Save notification settings</Button>
      </Card>
    </form>
  );
}

export function AccountForm({ data }: { data: ProfileBundle }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState(data.profile.email);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const save = useMutation({
    mutationFn: () => api.put('/auth/account', { currentPassword: current, email, newPassword: next || null }),
    onSuccess: () => {
      setCurrent('');
      setNext('');
      void qc.invalidateQueries({ queryKey: qk.me });
      void qc.invalidateQueries({ queryKey: qk.session });
      toast.success('Sign-in details saved');
    },
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Card>
        <p className="text-[15px] text-muted">Saving signs you out on your other devices.</p>
        <Field label="Email">{(id) => <Input id={id} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="New password" hint="At least 10 characters. Leave empty to keep your current one.">
          {(id, d) => <Input id={id} type="password" aria-describedby={d} minLength={10} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <Field label="Current password">{(id) => <Input id={id} type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}</Field>
        {save.error ? <p role="alert" className="text-sm text-danger">{save.error.message}</p> : null}
        <Button type="submit" size="lg" loading={save.isPending} className="w-full sm:w-auto sm:self-start">Save sign-in details</Button>
      </Card>
    </form>
  );
}

export function TelegramPanel({ data }: { data: ProfileBundle }) {
  const qc = useQueryClient();
  const link = useMutation({ mutationFn: () => api.post<{ code: string; url: string | null }>('/me/telegram/link') });
  const unlink = useMutation({ mutationFn: () => api.del('/me/telegram'), onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }) });
  const t = data.telegram;
  return (
    <Card>
      <div className="flex items-center gap-3">
        <h3 className="text-lg font-semibold">Telegram</h3>
        {t.linked ? <Badge tone="ok">Connected{t.username ? ` as @${t.username}` : ''}</Badge> : <Badge>Not connected</Badge>}
      </div>
      {!t.available ? (
        <p className="text-[15px] text-muted">The Telegram bot isn’t configured on this server yet. An admin needs to add a bot token (see the README).</p>
      ) : t.linked ? (
        <>
          <p className="text-[15px] text-muted">You’ll get new matches and reminders in Telegram. Forward posters or links to the bot to add them.</p>
          <Button variant="secondary" className="self-start" loading={unlink.isPending} onClick={() => unlink.mutate(undefined, { onSuccess: () => toast('Telegram disconnected') })}>
            Disconnect Telegram
          </Button>
        </>
      ) : (
        <>
          <p className="text-[15px] text-muted">Connect to get alerts on your phone and to forward Instagram posts, posters and PDFs straight to {t.botUsername ? `@${t.botUsername}` : 'the bot'}.</p>
          {link.data?.url ? (
            <div className="flex flex-col gap-2">
              <Button asChild className="self-start">
                <a href={link.data.url} target="_blank" rel="noreferrer">Open Telegram and tap Start</a>
              </Button>
              <p className="text-sm text-muted">This link works once and expires in 30 minutes. Come back and refresh this page after connecting.</p>
            </div>
          ) : (
            <Button className="self-start" loading={link.isPending} onClick={() => link.mutate()}>Connect Telegram</Button>
          )}
          {link.error ? <p className="text-sm text-danger">{link.error.message}</p> : null}
        </>
      )}
    </Card>
  );
}
