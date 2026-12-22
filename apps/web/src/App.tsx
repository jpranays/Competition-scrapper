import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { AppShell } from './components/layout/app-shell';
import { Spinner } from './components/ui/feedback';
import { useSession } from './lib/auth';
import { AuthPage } from './pages/auth';
import { DashboardPage } from './pages/dashboard';
import { DiscoverPage } from './pages/discover';
import { OpportunityPage } from './pages/opportunity';
import { TrackerPage } from './pages/tracker';
import { SubmitPage } from './pages/submit';
import { SettingsPage } from './pages/settings';
import { NotFoundPage } from './pages/not-found';

const AdminPage = lazy(() => import('./pages/admin/admin'));

function FullPageSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <Spinner />
    </div>
  );
}

function RequireAuth({ children }: { children: (user: NonNullable<ReturnType<typeof useSession>['data']>['user'] & object) => ReactNode }) {
  const { data, isLoading } = useSession();
  const location = useLocation();
  if (isLoading) return <FullPageSpinner />;
  if (!data?.user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children(data.user)}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<RequireAuth>{(user) => <AppShell user={user} />}</RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="discover" element={<DiscoverPage />} />
        <Route path="opportunities/:id" element={<OpportunityPage />} />
        <Route path="tracker" element={<TrackerPage />} />
        <Route path="submit" element={<SubmitPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="admin/*"
          element={
            <Suspense fallback={<Spinner />}>
              <AdminPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
