import { Tabs } from 'radix-ui';
import { useSearchParams } from 'react-router';
import { PageHeader } from '../components/layout/app-shell';
import { AccountForm, NotificationsForm, PreferencesForm, ProfileForm, TelegramPanel } from '../components/settings/forms';
import { ErrorState, Skeleton } from '../components/ui/feedback';
import { useMe } from '../lib/queries';

const TABS = [
  { value: 'preferences', label: 'What I’m looking for' },
  { value: 'profile', label: 'Profile' },
  { value: 'notifications', label: 'Notifications' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'account', label: 'Email and password' },
];

export function SettingsPage() {
  const { data, isLoading, error, refetch } = useMe();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'preferences';
  const welcome = sp.get('welcome') === '1';

  return (
    <div>
      <PageHeader
        title={welcome ? 'Welcome! Let’s set you up' : 'Settings'}
        description={welcome ? 'Tell us where you can perform and what you sing. You can change this any time.' : 'Matching preferences, profile and how we reach you.'}
      />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <Skeleton className="h-96 max-w-2xl" />
      ) : (
        <Tabs.Root value={tab} onValueChange={(v) => setSp({ tab: v }, { replace: true })}>
          <Tabs.List aria-label="Settings sections" className="rail relative -mx-4 mb-7 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {TABS.map((t) => (
              <Tabs.Trigger key={t.value} value={t.value} className="h-10 shrink-0 whitespace-nowrap rounded-full bg-leaf-wash px-4 text-[15px] font-medium text-ink-soft hover:text-ink data-[state=active]:bg-leaf data-[state=active]:font-semibold data-[state=active]:text-white">
                {t.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Tabs.Content value="preferences"><PreferencesForm data={data} /></Tabs.Content>
          <Tabs.Content value="profile"><ProfileForm data={data} /></Tabs.Content>
          <Tabs.Content value="notifications"><NotificationsForm data={data} /></Tabs.Content>
          <Tabs.Content value="telegram"><TelegramPanel data={data} /></Tabs.Content>
          <Tabs.Content value="account"><AccountForm data={data} /></Tabs.Content>
        </Tabs.Root>
      )}
    </div>
  );
}
