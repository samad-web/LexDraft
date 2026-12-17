import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  NurtureCandidate, NurtureLead, NurtureLeadDetail, NurtureMessage, NurtureOverview, NurtureSegment, NurtureSettings, NurtureTrack,
} from '@lexdraft/types';
import { api } from '@/lib/api';

// WhatsApp nurture API + hooks (build-docs/features/whatsapp-nurture.md).
// Kept apart from api.ts / queries.ts so this screen stays self-contained.

export type LeadFilter = 'active' | 'paused' | 'ended' | 'all';
export type LeadAction = 'pause' | 'resume' | 'stop' | 'restart' | 'opt_out' | 'opt_in';

export const nurtureApi = {
  overview: () => api.get<NurtureOverview>('/admin/nurture/overview'),
  leads: (status: LeadFilter) => api.get<{ items: NurtureLead[] }>('/admin/nurture/leads', { status }).then((r) => r.items),
  lead: (id: string) => api.get<NurtureLeadDetail>(`/admin/nurture/leads/${id}`),
  candidates: () => api.get<{ items: NurtureCandidate[] }>('/admin/nurture/candidates').then((r) => r.items),
  enroll: (userId: string) => api.post<NurtureLead>('/admin/nurture/leads', { userId }),
  act: (id: string, action: LeadAction) => api.patch<NurtureLead>(`/admin/nurture/leads/${id}`, { action }),
  note: (id: string, note: string) => api.patch<NurtureLead>(`/admin/nurture/leads/${id}`, { note }),
  send: (id: string, day: number, channel: 'manual' | 'auto', resend = false) =>
    api.post<{ body: string; waLink: string | null; recorded: boolean }>(`/admin/nurture/leads/${id}/send`, { day, channel, ...(resend ? { resend } : {}) }),
  skip: (id: string, day: number) => api.post<void>(`/admin/nurture/leads/${id}/skip`, { day }),
  messages: () => api.get<{ items: NurtureMessage[] }>('/admin/nurture/messages').then((r) => r.items),
  createMessage: (m: { track: NurtureTrack; segment: NurtureSegment; day: number; body: string; wasiTemplate?: string | null }) =>
    api.post<NurtureMessage>('/admin/nurture/messages', m),
  updateMessage: (id: string, patch: { body?: string; wasiTemplate?: string | null; active?: boolean }) =>
    api.patch<NurtureMessage>(`/admin/nurture/messages/${id}`, patch),
  deleteMessage: (id: string) => api.delete<void>(`/admin/nurture/messages/${id}`),
  updateSettings: (patch: Partial<Pick<NurtureSettings, 'autoEnroll' | 'autoSend' | 'autoSendNeedsOptIn' | 'approvedForClients'>>) =>
    api.patch<NurtureSettings>('/admin/nurture/settings', patch),
  sendTest: (m: { messageId: string; phone: string; channel: 'manual' | 'auto' }) =>
    api.post<{ body: string; waLink: string | null }>('/admin/nurture/test', m),
};

const ROOT = ['admin', 'nurture'] as const;
export const nurtureKeys = {
  overview: [...ROOT, 'overview'] as const,
  leads: (f: LeadFilter) => [...ROOT, 'leads', f] as const,
  lead: (id: string) => [...ROOT, 'lead', id] as const,
  candidates: [...ROOT, 'candidates'] as const,
  messages: [...ROOT, 'messages'] as const,
};

export const useNurtureOverview = () => useQuery({ queryKey: nurtureKeys.overview, queryFn: nurtureApi.overview, refetchInterval: 60_000 });
export const useNurtureLeads = (f: LeadFilter) => useQuery({ queryKey: nurtureKeys.leads(f), queryFn: () => nurtureApi.leads(f) });
export const useNurtureLead = (id: string | null) =>
  useQuery({ queryKey: nurtureKeys.lead(id ?? ''), queryFn: () => nurtureApi.lead(id!), enabled: !!id });
export const useNurtureCandidates = () => useQuery({ queryKey: nurtureKeys.candidates, queryFn: nurtureApi.candidates });
export const useNurtureMessages = () => useQuery({ queryKey: nurtureKeys.messages, queryFn: nurtureApi.messages });

/** Any change refreshes every nurture list (they are small). */
function useNurtureMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSettled: () => { void qc.invalidateQueries({ queryKey: ROOT }); } });
}

export const useEnroll = () => useNurtureMutation(nurtureApi.enroll);
export const useLeadAction = () => useNurtureMutation(({ id, action }: { id: string; action: LeadAction }) => nurtureApi.act(id, action));
export const useLeadNote = () => useNurtureMutation(({ id, note }: { id: string; note: string }) => nurtureApi.note(id, note));
export const useSendStep = () => useNurtureMutation(
  ({ id, day, channel, resend }: { id: string; day: number; channel: 'manual' | 'auto'; resend?: boolean }) => nurtureApi.send(id, day, channel, resend),
);
export const useSkipStep = () => useNurtureMutation(({ id, day }: { id: string; day: number }) => nurtureApi.skip(id, day));
export const useCreateMessage = () => useNurtureMutation(nurtureApi.createMessage);
export const useUpdateMessage = () => useNurtureMutation(
  ({ id, patch }: { id: string; patch: { body?: string; wasiTemplate?: string | null; active?: boolean } }) => nurtureApi.updateMessage(id, patch),
);
export const useDeleteMessage = () => useNurtureMutation(nurtureApi.deleteMessage);
export const useUpdateNurtureSettings = () => useNurtureMutation(nurtureApi.updateSettings);
export const useSendTest = () => useNurtureMutation(nurtureApi.sendTest);
/** Clients get nothing until the owner tested and approved (whatsapp-nurture.md). */
export const useApprovedForClients = () => useNurtureOverview().data?.settings.approvedForClients ?? false;
