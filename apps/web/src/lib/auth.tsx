import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, RegisterInput, SessionUser } from '@surtaal/shared';
import { api } from './api';
import { qk } from './queries';

export function useSession() {
  return useQuery({ queryKey: qk.session, queryFn: () => api.get<{ user: SessionUser | null }>('/auth/session'), staleTime: 60_000 });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LoginInput) => api.post<{ user: SessionUser }>('/auth/login', input),
    onSuccess: (data) => {
      qc.clear();
      qc.setQueryData(qk.session, data);
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RegisterInput) => api.post<{ user: SessionUser }>('/auth/register', input),
    onSuccess: (data) => {
      qc.clear();
      qc.setQueryData(qk.session, data);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(qk.session, { user: null });
    },
  });
}
