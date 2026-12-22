import { useEffect, useRef } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { PageHeader } from '../../components/layout/app-shell';
import { EmptyState } from '../../components/ui/feedback';
import { useSession } from '../../lib/auth';
import { cn } from '../../lib/utils';
import { ActivityPage } from './activity';
import { CompetitionEditor } from './editor';
import { OverviewPage } from './overview';
import { CompetitionsPage } from './competitions';
import { ReviewPage } from './review';
import { AdminSettingsPage } from './settings';
import { SourcesPage } from './sources';
import { UsersPage } from './users';

const TABS = [
  { to: '', label: 'Overview', end: true },
  { to: 'review', label: 'Review queue' },
  { to: 'opportunities', label: 'Opportunities' },
  { to: 'sources', label: 'Sources & keywords' },
  { to: 'activity', label: 'Activity & logs' },
  { to: 'users', label: 'Users' },
  { to: 'settings', label: 'Settings' },
];

export default function AdminPage() {
  const { data } = useSession();
  const { pathname } = useLocation();
  const tabs = useRef<HTMLElement>(null);
  // Keep the open section visible in the swipeable tab row.
  useEffect(() => {
    tabs.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [pathname]);
  if (data?.user?.role !== 'admin') return <EmptyState title="Admins only">You don’t have access to this area.</EmptyState>;
  return (
    <div>
      <PageHeader title="Admin" description="Keep discovery healthy and the listings accurate." />
      <nav ref={tabs} aria-label="Admin sections" className="rail relative -mx-4 mb-7 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to === '' ? '/admin' : `/admin/${t.to}`}
            end={t.end}
            className={({ isActive }) => cn('grid h-10 shrink-0 place-items-center whitespace-nowrap rounded-full px-4 text-[15px] font-medium', isActive ? 'bg-leaf font-semibold text-white' : 'bg-leaf-wash text-ink-soft hover:text-ink')}
          >
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<OverviewPage />} />
        <Route path="review" element={<ReviewPage />} />
        <Route path="opportunities" element={<CompetitionsPage />} />
        <Route path="opportunities/new" element={<CompetitionEditor />} />
        <Route path="opportunities/:id" element={<CompetitionEditor />} />
        <Route path="sources" element={<SourcesPage />} />
        <Route path="activity" element={<ActivityPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
      </Routes>
    </div>
  );
}
