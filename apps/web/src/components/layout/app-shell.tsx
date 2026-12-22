import { DropdownMenu, Popover } from 'radix-ui';
import { Bell, Compass, LogOut, Plus, Settings, Shield, Star, Sun } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { ErrorBoundary } from '../error-boundary';
import { useQueryClient } from '@tanstack/react-query';
import type { SessionUser } from '@surtaal/shared';
import { api } from '../../lib/api';
import { useLogout } from '../../lib/auth';
import { qk, useConfig, useNotifications } from '../../lib/queries';
import { cn, relativeTime } from '../../lib/utils';

const NAV = [
  { to: '/', label: 'Today', icon: Sun, end: true },
  { to: '/discover', label: 'Discover', icon: Compass },
  { to: '/submit', label: 'Add', icon: Plus },
  { to: '/tracker', label: 'Tracker', icon: Star },
];

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#06382B" />
      <circle cx="21.5" cy="10.5" r="4.5" fill="#CF0F59" />
      <path d="M5.5 21c3.5-9 7-9 10.5 0s7 9 10.5 0" fill="none" stroke="#FFC21A" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ name }: { name: string }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={`${name} home`}>
      <Mark className="size-9" />
      <span className="display text-[23px]">{name}</span>
    </Link>
  );
}

/** Settings, Admin and Sign out: reachable on every screen size. */
function AccountMenu({ user }: { user: SessionUser }) {
  const logout = useLogout();
  const navigate = useNavigate();
  const item = 'flex cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-3 py-3 text-[16px] outline-none data-[highlighted]:bg-leaf-wash [&_svg]:size-5 [&_svg]:text-leaf';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label="Account menu" className="flex min-w-0 items-center gap-3 rounded-full lg:w-full lg:rounded-[var(--radius-control)] lg:p-2 lg:text-left lg:hover:bg-leaf-wash">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-leaf text-[17px] font-bold text-white">{user.displayName.trim().charAt(0).toUpperCase() || '?'}</span>
        <span className="hidden min-w-0 lg:block">
          <span className="block truncate text-[15px] font-semibold">{user.displayName}</span>
          <span className="block truncate text-[13px] text-muted">{user.email}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 w-64 rounded-[var(--radius-card)] border border-line bg-surface p-1.5 shadow-[0_18px_44px_-14px_rgba(6,56,43,0.45)]">
          <p className="truncate px-3 pb-2 pt-2 text-sm text-muted lg:hidden">{user.email}</p>
          <DropdownMenu.Item className={item} onSelect={() => navigate('/settings')}><Settings aria-hidden /> Settings</DropdownMenu.Item>
          {user.role === 'admin' ? <DropdownMenu.Item className={item} onSelect={() => navigate('/admin')}><Shield aria-hidden /> Admin</DropdownMenu.Item> : null}
          <DropdownMenu.Item className={item} onSelect={() => logout.mutate(undefined, { onSuccess: () => navigate('/login') })}><LogOut aria-hidden /> Sign out</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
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
      <Popover.Trigger className="relative grid size-10 place-items-center rounded-full text-ink-soft hover:bg-leaf-wash" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Bell className="size-[22px]" />
        {unread ? <span className="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-rani px-1 text-[11px] font-bold leading-4 text-white">{unread > 9 ? '9+' : unread}</span> : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} collisionPadding={12} className="z-50 w-[min(380px,calc(100vw-1.5rem))] rounded-[12px] border border-line bg-surface p-2 shadow-[0_16px_40px_-12px_rgba(6,56,43,0.45)]">
          <p className="px-2 py-1.5 text-sm font-semibold">Notifications</p>
          {data?.items.length ? (
            <ul className="max-h-[60vh] overflow-y-auto">
              {data.items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => n.competitionId && navigate(`/opportunities/${n.competitionId}`)}
                    className={cn('w-full rounded-md px-2 py-2.5 text-left hover:bg-paper', !n.readAt && 'bg-leaf-wash/50')}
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
  const location = useLocation();
  const brand = config?.brandName ?? 'SurTaal';
  const side = [...NAV, { to: '/settings', label: 'Settings', icon: Settings }, ...(user.role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: Shield }] : [])];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[236px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col px-4 py-6 lg:flex">
        <div className="flex items-center justify-between pl-2">
          <Logo name={brand} />
          <NotificationBell />
        </div>
        <nav className="mt-9 flex flex-col gap-1" aria-label="Main">
          {side.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => cn('flex items-center gap-3.5 rounded-full px-4 py-2.5 text-[16px] font-medium text-ink-soft hover:bg-leaf-wash', isActive && 'bg-leaf font-semibold text-white hover:bg-leaf')}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto">
          <AccountMenu user={user} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between bg-paper px-4 sm:px-6 lg:hidden">
          <Logo name={brand} />
          <div className="flex items-center gap-1.5">
            <NotificationBell />
            <AccountMenu user={user} />
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 pb-32 pt-5 sm:px-6 lg:px-8 lg:pb-16 lg:pt-6">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('group flex flex-col items-center gap-0.5 pb-2 pt-2 text-[13px] font-medium text-muted', isActive && 'font-semibold text-leaf-deep')}>
            {({ isActive }) => (
              <>
                <span className={cn('grid h-8 w-14 place-items-center rounded-full', isActive && 'bg-marigold text-ink')}>
                  <Icon className="size-[22px]" aria-hidden />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 lg:mb-8">
      <div>
        <h1 className="display text-[36px] sm:text-[52px]">{title}</h1>
        {description ? <p className="mt-2 max-w-[60ch] text-[16px] text-muted">{description}</p> : null}
      </div>
      {actions}
    </div>
  );
}
