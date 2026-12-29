import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { SalesMe } from '@lexdraft/types';
import { useAuthStore } from '@/store/auth';
import { salesTeamApi as A, salesTeamKeys as K, type SalesComposeBody } from './api';

// react-query hooks for /sales. Keys live under ['sales-team', ...].

export function useSalesMe() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({ queryKey: K.me, queryFn: A.me, enabled: !!userId, staleTime: 60_000, retry: false });
}
/** The signed-in person in /sales (undefined while loading). */
export const useSalesViewer = (): SalesMe | undefined => useSalesMe().data;

export const useToday = () => useQuery({ queryKey: K.today, queryFn: A.today, refetchInterval: 120_000 });
export const useBoard = (assigned: string, enabled = true) => useQuery({
  queryKey: K.board(assigned), queryFn: () => A.board(assigned === 'all' ? undefined : assigned), enabled,
});
export const useLeadSearch = (q: string) => useQuery({
  queryKey: K.leads(q), queryFn: () => A.leads({ q, stage: 'all', pageSize: 30 }), enabled: q.trim().length >= 2,
});
export const useLead = (id: string) => useQuery({ queryKey: K.lead(id), queryFn: () => A.lead(id) });
export const useThread = (id: string) => useQuery({ queryKey: K.thread(id), queryFn: () => A.thread(id), refetchOnWindowFocus: true });
export const useTemplates = () => useQuery({ queryKey: K.templates, queryFn: A.templates, staleTime: 5 * 60_000 });
export const useMeetings = (from: string, to: string) => useQuery({ queryKey: K.meetings(from, to), queryFn: () => A.meetings(from, to) });
export const useMissed = (enabled: boolean) => useQuery({ queryKey: K.missed, queryFn: A.missed, enabled, refetchInterval: 120_000 });
export const useTeam = (enabled: boolean) => useQuery({ queryKey: K.team, queryFn: A.team, enabled });
export const useNotifications = () => useQuery({ queryKey: K.notifications, queryFn: A.notifications, refetchInterval: 60_000 });

/** After any change to a lead: everything that may show it. */
export function refreshLead(qc: QueryClient, leadId?: string | null): void {
  if (leadId) {
    void qc.invalidateQueries({ queryKey: K.lead(leadId) });
  }
  void qc.invalidateQueries({ queryKey: K.today });
  void qc.invalidateQueries({ queryKey: K.boardAll });
  void qc.invalidateQueries({ queryKey: K.leadsAll });
  void qc.invalidateQueries({ queryKey: K.missed });
}

export function refreshMeetings(qc: QueryClient, leadId?: string | null): void {
  void qc.invalidateQueries({ queryKey: K.meetingsAll });
  refreshLead(qc, leadId);
}

/** A mutation on one lead that refreshes the lead everywhere when it works. */
export function useLeadAction<V, R>(leadId: string, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => refreshLead(qc, leadId) });
}

export function useAccept() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leadId: string) => A.accept(leadId),
    onSuccess: (_r, leadId) => { refreshLead(qc, leadId); void qc.invalidateQueries({ queryKey: K.notifications }); },
  });
}

export function useAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ leadId, userId }: { leadId: string; userId: string | null }) => A.assign(leadId, userId),
    onSuccess: (_r, v) => { refreshLead(qc, v.leadId); void qc.invalidateQueries({ queryKey: K.team }); },
  });
}

export function useSetAvailable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (available: boolean) => A.setAvailable(available),
    onSuccess: (me) => {
      if (me && typeof me === 'object' && 'role' in me) qc.setQueryData(K.me, me);
      else void qc.invalidateQueries({ queryKey: K.me });
    },
  });
}

// ---- actions shared by several screens (pure, so the tests can call them) ----

/** Reveal the full number (logged) and give the tel: link. */
export async function revealPhone(leadId: string): Promise<string> {
  const r = await A.revealPhone(leadId);
  if (!r?.phone) throw new Error('No phone number on this lead.');
  return r.phone;
}

export type SendResult =
  | { status: 'sent' }
  | { status: 'blocked'; reason: string; body: string }
  | { status: 'missing'; missing: string[]; body: string };

/** Check the message first (24-hour rule, missing {{variables}}), then send it. */
export async function sendWithCheck(leadId: string, body: SalesComposeBody): Promise<SendResult> {
  const p = await A.preview(leadId, body);
  if (p.blocked) return { status: 'blocked', reason: p.blocked, body: p.body };
  if (p.missing.length) return { status: 'missing', missing: p.missing, body: p.body };
  await A.send(leadId, body);
  return { status: 'sent' };
}
