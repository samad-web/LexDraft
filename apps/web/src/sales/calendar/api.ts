import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { SalesAvailability, SalesCalendar, SalesTeamLeadDetail, SalesTimeOff, SalesTimeOffInput, SalesWorkHours } from '@lexdraft/types';
import { api } from '@/lib/api';
import { salesTeamKeys } from '../api';
import { refreshLead } from '../queries';

// Team calendar, working hours and time off (/api/sales/calendar,
// /api/sales/availability: sales-team.md Phase 2). The server scopes it:
// a rep only ever gets their own.

const B = '/sales';

export const calendarApi = {
  calendar: (q: { from: string; to: string; assigned?: string }) =>
    api.get<SalesCalendar>(`${B}/calendar`, q.assigned ? q : { from: q.from, to: q.to }),
  availability: () => api.get<SalesAvailability[]>(`${B}/availability`),
  setHours: (userId: string, workHours: SalesWorkHours | null) => api.patch<SalesAvailability>(`${B}/availability/${userId}/hours`, { workHours }),
  addTimeOff: (userId: string, body: SalesTimeOffInput) => api.post<SalesTimeOff>(`${B}/availability/${userId}/time-off`, body),
  cancelTimeOff: (id: string) => api.post<void>(`${B}/time-off/${id}/cancel`),
  /** PATCH /leads/:id { language }: two letters, or null for "not set". */
  setLeadLanguage: (leadId: string, language: string | null) => api.patch<SalesTeamLeadDetail>(`${B}/leads/${leadId}`, { language }),
};

// The calendar sits under the meetings key, so every meeting change refreshes it too.
export const calendarKeys = {
  calendarAll: [...salesTeamKeys.meetingsAll, 'calendar'] as const,
  calendar: (from: string, to: string, assigned: string) => [...salesTeamKeys.meetingsAll, 'calendar', from, to, assigned] as const,
  availability: [...salesTeamKeys.root, 'availability'] as const,
};

/** assigned: 'all' or a user id (managers); reps always get their own. */
export const useCalendar = (from: string, to: string, assigned = 'all') => useQuery({
  queryKey: calendarKeys.calendar(from, to, assigned),
  queryFn: () => calendarApi.calendar({ from, to, assigned: assigned === 'all' ? undefined : assigned }),
});
export const useAvailability = () => useQuery({ queryKey: calendarKeys.availability, queryFn: calendarApi.availability, staleTime: 60_000 });

/** After hours or time off change: the person pages and the calendar. */
export function refreshAvailability(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: calendarKeys.availability });
  void qc.invalidateQueries({ queryKey: calendarKeys.calendarAll });
}

export function useAvailabilityAction<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => refreshAvailability(qc) });
}

export function useLeadLanguage(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (language: string | null) => calendarApi.setLeadLanguage(leadId, language),
    onSuccess: () => refreshLead(qc, leadId),
  });
}
