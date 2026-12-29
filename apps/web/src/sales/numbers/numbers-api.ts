import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesNumbers, SalesPreferences } from '@lexdraft/types';
import { api } from '@/lib/api';
import { salesTeamKeys } from '../api';

// Numbers and the morning email switch (Phase 2). Kept here, next to the
// pages that use them. The server scopes it: a rep only gets their own.

export const numbersApi = {
  numbers: (q: { from: string; to: string; userId?: string }) =>
    api.get<SalesNumbers>('/sales/numbers', q.userId ? q : { from: q.from, to: q.to }),
  preferences: () => api.get<SalesPreferences>('/sales/me/preferences'),
  setPreferences: (patch: Pick<SalesPreferences, 'morningEmail'>) => api.patch<SalesPreferences>('/sales/me/preferences', patch),
};

export const numbersKeys = {
  all: [...salesTeamKeys.root, 'numbers'] as const,
  numbers: (from: string, to: string, userId: string) => [...salesTeamKeys.root, 'numbers', from, to, userId] as const,
  preferences: [...salesTeamKeys.root, 'preferences'] as const,
};

export const useNumbers = (from: string, to: string, userId?: string) => useQuery({
  queryKey: numbersKeys.numbers(from, to, userId ?? 'all'),
  queryFn: () => numbersApi.numbers({ from, to, userId }),
  staleTime: 60_000,
});

export const usePreferences = (enabled: boolean) => useQuery({
  queryKey: numbersKeys.preferences, queryFn: numbersApi.preferences, enabled,
});

export function useSetMorningEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (morningEmail: boolean) => numbersApi.setPreferences({ morningEmail }),
    onSuccess: (p) => { if (p && typeof p === 'object') qc.setQueryData(numbersKeys.preferences, p); },
  });
}
