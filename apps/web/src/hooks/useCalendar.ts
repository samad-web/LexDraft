import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { refreshMatterData } from '@/lib/refresh';
import type { CalendarHearing, CalendarMonth, CalendarWeek } from '@lexdraft/types';
import { api } from '@/lib/api';

export function useCalendarWeek(start?: string) {
  return useQuery({
    queryKey: ['calendar', 'week', start ?? 'current'],
    queryFn: () => api.get<CalendarWeek>('/hearings/week', start ? { start } : undefined),
  });
}

export function useCalendarMonth(year: number, month: number, enabled = true) {
  return useQuery({
    queryKey: ['calendar', 'month', year, month],
    queryFn: () => api.get<CalendarMonth>('/hearings/month', { year, month }),
    enabled,
  });
}

/** Hearings between two days (YYYY-MM-DD, inclusive) - the Cause List. */
export function useHearingsRange(from: string, to: string) {
  return useQuery({
    queryKey: ['calendar', 'range', from, to],
    queryFn: () => api.get<{ items: CalendarHearing[] }>('/hearings/range', { from, to }),
    select: (r) => r.items,
  });
}

/** "Sync from eCourts": refresh the firm's matters (hearings, next dates,
 *  orders) in the background. */
export function useSyncFirmFromEcourts() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ queued: number; total: number; closed?: number }>('/ecourts/sync/firm'),
    // The sync runs in the background; refresh now and again shortly after
    // so the first results show without a reload.
    onSuccess: () => {
      refreshMatterData(qc);
      setTimeout(() => refreshMatterData(qc), 20_000);
    },
  });
}

export function useCalendarDay(iso: string | undefined) {
  return useQuery({
    queryKey: ['calendar', 'day', iso],
    queryFn: () => api.get<{ items: CalendarHearing[] }>(`/hearings/day/${iso}`),
    enabled: !!iso,
    select: (r) => r.items,
  });
}

export interface CreateHearingInput {
  case: string;
  time: string;
  court: string;
  purpose: string;
  status: 'today' | 'upcoming' | 'past';
  date?: string;
  judge?: string;
  /** Pins the hearing to this exact case row instead of letting the server
   *  fall back to a title-match lookup (which picks the newest case among
   *  same-titled matters — see hearings.service.ts ensureCaseId). */
  caseId?: string;
}

export function useCreateHearing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateHearingInput) => api.post<CalendarHearing>('/hearings', input),
    onSuccess: () => {
      refreshMatterData(qc);
    },
  });
}

export interface UpdateHearingInput extends CreateHearingInput {
  id: string;
}

export function useUpdateHearing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...patch }: UpdateHearingInput) =>
      api.patch<CalendarHearing>(`/hearings/${id}`, patch),
    onSuccess: () => {
      refreshMatterData(qc);
    },
  });
}

export function useDeleteHearing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/hearings/${id}`),
    onSuccess: () => {
      refreshMatterData(qc);
    },
  });
}

export interface AdjournHearingInput {
  id: string;
  /** YYYY-MM-DD, after the hearing's date and not before today. */
  to: string;
  reason?: string;
}

/** "Adjourned to <date>": marks the hearing adjourned, adds the next hearing,
 *  moves the case's next date and logs it in the case's diary. */
export function useAdjournHearing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: AdjournHearingInput) =>
      api.post<{ hearing: CalendarHearing; next: CalendarHearing | null }>(`/hearings/${id}/adjourn`, body),
    onSuccess: () => {
      refreshMatterData(qc);
    },
  });
}
