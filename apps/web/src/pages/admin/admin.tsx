import { NavLink, Route, Routes } from 'react-router';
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
  if (data?.user?.role !== 'admin') return <EmptyState title="Admins only">You don’t have access to this area.</EmptyState>;
  return (
    <div>
      <PageHeader title="Admin" description="Keep discovery healthy and the listings accurate." />
      <nav aria-label="Admin sections" className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-line px-1">
        {TABS.map((t) => (
          <NavLink
            key={t.to}
            to={t.to === '' ? '/admin' : `/admin/${t.to}`}
            end={t.end}
            className={({ isActive }) => cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[15px]', isActive ? 'border-peacock font-semibold text-ink' : 'border-transparent text-muted hover:text-ink')}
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
