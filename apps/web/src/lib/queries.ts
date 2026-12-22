import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DashboardStats,
  NotificationPreferencesInput,
  OpportunityCard,
  OpportunityDetail,
  OpportunityQueryInput,
  Paginated,
  PreferencesInput,
  ProfileInput,
  TrackingUpdateInput,
  CorrectionInput,
} from '@surtaal/shared';
import { api, toQuery } from './api';
import type { InAppNotification, ProfileBundle, PublicConfig, Submission } from './types';

export const qk = {
  config: ['config'] as const,
  session: ['session'] as const,
  me: ['me'] as const,
  stats: ['opportunities', 'stats'] as const,
  list: (q: OpportunityQueryInput) => ['opportunities', 'list', q] as const,
  detail: (id: string) => ['opportunities', 'detail', id] as const,
  submissions: ['submissions'] as const,
  submission: (id: string) => ['submissions', id] as const,
  notifications: ['notifications'] as const,
};

export const useConfig = () => useQuery({ queryKey: qk.config, queryFn: () => api.get<PublicConfig>('/config'), staleTime: 5 * 60_000 });
export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => api.get<ProfileBundle>('/me') });
export const useStats = () => useQuery({ queryKey: qk.stats, queryFn: () => api.get<DashboardStats>('/opportunities/stats') });

export const useOpportunities = (q: OpportunityQueryInput) =>
  useQuery({ queryKey: qk.list(q), queryFn: () => api.get<Paginated<OpportunityCard>>(`/opportunities${toQuery(q as Record<string, unknown>)}`), placeholderData: keepPreviousData });

export const useOpportunity = (id: string) => useQuery({ queryKey: qk.detail(id), queryFn: () => api.get<OpportunityDetail>(`/opportunities/${encodeURIComponent(id)}`), retry: (n, e) => (e as { status?: number }).status !== 404 && n < 2 });

export const useNotifications = () =>
  useQuery({ queryKey: qk.notifications, queryFn: () => api.get<{ items: InAppNotification[]; unread: number }>('/me/notifications'), refetchInterval: 60_000 });

export function useTracking(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TrackingUpdateInput) => api.patch(`/opportunities/${id}/tracking`, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['opportunities'] });
    },
  });
}

export function useCorrection(id: string) {
  return useMutation({ mutationFn: (input: CorrectionInput) => api.post(`/opportunities/${id}/corrections`, input) });
}

function useMeMutation<T>(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: T) => api.put<ProfileBundle>(path, input),
    onSuccess: (data) => {
      qc.setQueryData(qk.me, data);
      void qc.invalidateQueries({ queryKey: ['opportunities'] });
      void qc.invalidateQueries({ queryKey: qk.session });
    },
  });
}
export const useUpdateProfile = () => useMeMutation<ProfileInput>('/me/profile');
export const useUpdatePreferences = () => useMeMutation<PreferencesInput>('/me/preferences');
export const useUpdateNotificationPrefs = () => useMeMutation<NotificationPreferencesInput>('/me/notification-preferences');

export const useSubmissions = () =>
  useQuery({
    queryKey: qk.submissions,
    queryFn: () => api.get<Submission[]>('/submissions'),
    refetchInterval: (q) => (q.state.data?.some((s) => s.status === 'pending' || s.status === 'processing') ? 2500 : false),
  });

export function useSubmit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (form: FormData) => api.post<{ id: string; duplicate: boolean }>('/submissions', form),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.submissions }),
  });
}
