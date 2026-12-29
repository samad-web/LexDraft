import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DiaryEntry } from '@lexdraft/types';
import { api } from '@/lib/api';
import { refreshMatterData } from '@/lib/refresh';

export function useDiary() {
  return useQuery({
    queryKey: ['diary'],
    queryFn: () => api.get<{ items: DiaryEntry[] }>('/diary'),
    select: (r) => r.items,
  });
}

export function useDiaryEntry(id: string | null) {
  return useQuery({
    queryKey: ['diary', id],
    queryFn: () => api.get<DiaryEntry>(`/diary/${id}`),
    enabled: !!id,
  });
}

export function useCreateDiaryEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Omit<DiaryEntry, 'id'>) => api.post<DiaryEntry>('/diary', input),
    // A next date on an entry filed under a case adds the case's hearing and
    // moves its next date, so the case page and Calendar refresh too.
    onSuccess: () => refreshMatterData(qc),
  });
}

export function useUpdateDiaryEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Omit<DiaryEntry, 'id'>> }) =>
      api.patch<DiaryEntry>(`/diary/${id}`, patch),
    onSuccess: () => refreshMatterData(qc),
  });
}

export function useDeleteDiaryEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/diary/${id}`),
    onSuccess: () => refreshMatterData(qc),
  });
}
