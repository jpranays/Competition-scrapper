import { Popover } from 'radix-ui';
import { Bell, Compass, LayoutDashboard, ListChecks, LogOut, Settings, Shield, Upload } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ErrorBoundary } from '../error-boundary';
import { useQueryClient } from '@tanstack/react-query';
import type { SessionUser } from '@surtaal/shared';
import { api } from '../../lib/api';
import { useLogout } from '../../lib/auth';
import { qk, useConfig, useNotifications } from '../../lib/queries';
import { cn, relativeTime } from '../../lib/utils';

const NAV = [
  { to: '/', label: 'Today', icon: LayoutDashboard, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/tracker', label: 'My tracker', icon: ListChecks },
  { to: '/submit', label: 'Submit', icon: Upload },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Logo({ name }: { name: string }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={`${name} home`}>
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="8" fill="#16213E" />
        <path d="M8 20c3-8 5-8 8 0s5 8 8 0" fill="none" stroke="#F2A900" strokeWidth="3" strokeLinecap="round" />
        <circle cx="16" cy="9" r="2" fill="#5FB8BC" />
      </svg>
      <span className="display text-[21px]">{name}</span>
    </Link>
  );
}

function NotificationBell() {
  const { data } = useNotifications();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const unread = data?.unread ?? 0;
  return (
    <Popover.Root
      onOpenChange={(open) => {
        if (!open && unread) void api.post('/me/notifications/read-all').then(() => qc.invalidateQueries({ queryKey: qk.notifications }));
      }}
    >
      <Popover.Trigger className="relative rounded-md p-2 text-ink-soft hover:bg-ink/5" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Bell className="size-5" />
        {unread ? <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-marigold px-1 text-[11px] font-bold leading-4 text-ink">{unread > 9 ? '9+' : unread}</span> : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-[min(380px,calc(100vw-1.5rem))] rounded-[12px] border border-line bg-surface p-2 shadow-[0_16px_40px_-12px_rgba(22,33,62,0.3)]">
          <p className="px-2 py-1.5 text-sm font-semibold">Notifications</p>
          {data?.items.length ? (
            <ul className="max-h-[60vh] overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => n.competitionId && navigate(`/opportunities/${n.competitionId}`)}
                    className={cn('w-full rounded-md px-2 py-2 text-left hover:bg-paper', !n.readAt && 'bg-peacock-wash/50')}
                  >
                    <span className="line-clamp-2 text-[15px] font-medium">{n.title}</span>
                    <span className="text-[13px] text-muted">{relativeTime(n.createdAt)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 pb-3 text-sm text-muted">New matches and deadline reminders will appear here.</p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function AppShell({ user }: { user: SessionUser }) {
  const { data: config } = useConfig();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const brand = config?.brandName ?? 'SurTaal';
  const items = user.role === 'admin' ? [...NAV, { to: '/admin', label: 'Admin', icon: Shield }] : NAV;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-3 py-5 lg:flex">
        <div className="px-2">
          <Logo name={brand} />
          <p className="mt-1 text-[13px] text-muted">{config?.brandTagline}</p>
        </div>
        <nav className="mt-8 flex flex-col gap-0.5" aria-label="Main">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => cn('flex items-center gap-3 rounded-md px-2.5 py-2 text-[15px] text-ink-soft hover:bg-paper', isActive && 'bg-paper font-semibold text-ink')}
            >
              <Icon className="size-[18px]" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto border-t border-line px-2 pt-4">
          <p className="truncate text-sm font-medium">{user.displayName}</p>
          <p className="truncate text-[13px] text-muted">{user.email}</p>
          <button
            type="button"
            onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}
            className="mt-3 inline-flex items-center gap-2 text-sm text-muted hover:text-ink"
          >
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur lg:justify-end lg:px-8">
          <div className="lg:hidden">
            <Logo name={brand} />
          </div>
          <NotificationBell />
        </header>
        <main id="main" className="mx-auto w-full max-w-[1180px] flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-12">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex flex-col items-center gap-0.5 py-2 text-[12px] text-muted', isActive && 'text-peacock')}>
            <Icon className="size-5" aria-hidden />
            {label === 'My tracker' ? 'Tracker' : label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-[32px] sm:text-[38px]">{title}</h1>
        {description ? <p className="mt-1 max-w-prose text-[15px] text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
