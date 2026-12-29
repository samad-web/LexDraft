import { useQuery } from '@tanstack/react-query';
import type { SalesVisitActionResult, SalesVisitMessageResult, SalesVisitMessages } from '@lexdraft/types';
import { api } from '@/lib/api';
import { salesTeamKeys } from '../api';

// Visits and the meeting buttons: /api/sales/meetings/:id/on-my-way,
// /check-in, /check-out, /send, /api/sales/leads/:id/introduce and
// /api/sales/visits/messages (services/sales-team/visits.ts).

const B = '/sales';

export const visitsApi = {
  messages: () => api.get<SalesVisitMessages>(`${B}/visits/messages`),
  onMyWay: (id: string, notifyLead: boolean) => api.post<SalesVisitActionResult>(`${B}/meetings/${id}/on-my-way`, { notifyLead }),
  checkIn: (id: string, body: { lat: number; lng: number; accuracyM: number | null }) =>
    api.post<SalesVisitActionResult>(`${B}/meetings/${id}/check-in`, body),
  checkOut: (id: string) => api.post<SalesVisitActionResult>(`${B}/meetings/${id}/check-out`),
  send: (id: string, template: 'visit_confirmed' | 'meeting_reminder') => api.post<SalesVisitActionResult>(`${B}/meetings/${id}/send`, { template }),
  introduce: (leadId: string) => api.post<{ message: SalesVisitMessageResult }>(`${B}/leads/${leadId}/introduce`),
};

export const visitMessagesKey = [...salesTeamKeys.root, 'visit-messages'] as const;

/** Whether each button's template can go now (one request, shared by every meeting on the screen). */
export const useVisitMessages = () => useQuery({ queryKey: visitMessagesKey, queryFn: visitsApi.messages, staleTime: 5 * 60_000 });
