import type {
  SalesAlert, SalesCallOutcome, SalesMeeting, SalesMeetingInput, SalesMeetingPatch, SalesMe, SalesMessagePreview, SalesMissed,
  SalesNewLeadInput, SalesOutcomeInput, SalesStaffMember, SalesStage, SalesTeamBoardColumn, SalesTeamLeadCard,
  SalesTeamLeadDetail, SalesTeamLeadList, SalesTeamLeadQuery, SalesTemperature, SalesTemplate, SalesThread, SalesToday,
} from '@lexdraft/types';
import { api } from '@/lib/api';

// DifAi Sales dashboard (/sales, build-docs/features/sales-team.md).
// Every call goes to /api/sales/* (the api helper adds the base URL and the
// bearer). The server scopes everything: a rep only ever gets their own work.

const B = '/sales';

/** What the composer sends: a template or free text. */
export interface SalesComposeBody { templateKey?: string | null; text?: string | null }

/** A template as the sales dashboard sees it (the owner edits them in /admin). */
export type SalesTeamTemplate = Pick<SalesTemplate, 'key' | 'name' | 'body'> & Partial<Pick<SalesTemplate, 'id' | 'category' | 'active'>>;

export const salesTeamApi = {
  me: () => api.get<SalesMe>(`${B}/me`),
  setAvailable: (available: boolean) => api.patch<SalesMe>(`${B}/me`, { available }),

  today: () => api.get<SalesToday>(`${B}/today`),
  board: (assigned?: string) => api.get<SalesTeamBoardColumn[]>(`${B}/board`, assigned ? { assigned } : undefined),
  leads: (q: SalesTeamLeadQuery) => api.get<SalesTeamLeadList>(`${B}/leads`, q as Record<string, unknown>),
  lead: (id: string) => api.get<SalesTeamLeadDetail>(`${B}/leads/${id}`),
  createLead: (body: SalesNewLeadInput) => api.post<SalesTeamLeadCard>(`${B}/leads`, body),
  updateLead: (id: string, patch: { nextFollowUpAt?: string | null; temperature?: SalesTemperature }) =>
    api.patch<SalesTeamLeadCard>(`${B}/leads/${id}`, patch),
  /** The full number, for this lead only. Every reveal is logged on the server. */
  revealPhone: (id: string) => api.post<{ phone: string }>(`${B}/leads/${id}/reveal-phone`),
  accept: (id: string) => api.post<SalesTeamLeadCard>(`${B}/leads/${id}/accept`),
  giveBack: (id: string, body: { reason: string; note?: string | null }) => api.post<void>(`${B}/leads/${id}/return`, body),
  assign: (id: string, userId: string | null) => api.post<SalesTeamLeadCard>(`${B}/leads/${id}/assign`, { userId }),
  moveStage: (id: string, body: { stage: SalesStage; lostReason?: string | null }) => api.post<SalesTeamLeadCard>(`${B}/leads/${id}/stage`, body),
  logContact: (id: string, body: { outcome: SalesCallOutcome; note?: string | null; callBackAt?: string | null }) =>
    api.post<void>(`${B}/leads/${id}/contact`, body),
  addNote: (id: string, note: string) => api.post<void>(`${B}/leads/${id}/notes`, { note }),

  thread: (id: string) => api.get<SalesThread>(`${B}/leads/${id}/thread`),
  templates: () => api.get<SalesTeamTemplate[]>(`${B}/templates`),
  preview: (id: string, body: SalesComposeBody) => api.post<SalesMessagePreview>(`${B}/leads/${id}/messages/preview`, body),
  send: (id: string, body: SalesComposeBody) => api.post<{ status: string }>(`${B}/leads/${id}/messages`, body),
  // The API records the text that was sent by hand (sales.routes.ts: { text }).
  sentByHand: (id: string, body: { body: string; templateKey?: string | null }) =>
    api.post<void>(`${B}/leads/${id}/messages/sent-by-hand`, { text: body.body }),

  meetings: (from: string, to: string) => api.get<SalesMeeting[]>(`${B}/meetings`, { from, to }),
  bookMeeting: (body: SalesMeetingInput) => api.post<SalesMeeting>(`${B}/meetings`, body),
  updateMeeting: (id: string, patch: SalesMeetingPatch) => api.patch<SalesMeeting>(`${B}/meetings/${id}`, patch),
  saveOutcome: (id: string, body: SalesOutcomeInput) => api.post<SalesMeeting>(`${B}/meetings/${id}/outcome`, body),

  /** Not in the endpoint list given to the web: PATCH /api/sales/tasks/:id { done }. */
  setTaskDone: (id: string, done: boolean) => api.patch<void>(`${B}/tasks/${id}`, { done }),

  missed: () => api.get<SalesMissed>(`${B}/missed`),
  team: () => api.get<SalesStaffMember[]>(`${B}/team`),

  notifications: () => api.get<SalesAlert[]>(`${B}/notifications`, { unread: 1 }),
  markRead: (id: string) => api.post<void>(`${B}/notifications/${id}/read`),
  markAllRead: () => api.post<void>(`${B}/notifications/read-all`),
};

const ROOT = ['sales-team'] as const;
export const salesTeamKeys = {
  root: ROOT,
  me: [...ROOT, 'me'] as const,
  today: [...ROOT, 'today'] as const,
  boardAll: [...ROOT, 'board'] as const,
  board: (assigned: string) => [...ROOT, 'board', assigned] as const,
  leadsAll: [...ROOT, 'leads'] as const,
  leads: (q: string) => [...ROOT, 'leads', q] as const,
  lead: (id: string) => [...ROOT, 'lead', id] as const,
  thread: (id: string) => [...ROOT, 'thread', id] as const,
  templates: [...ROOT, 'templates'] as const,
  meetingsAll: [...ROOT, 'meetings'] as const,
  meetings: (from: string, to: string) => [...ROOT, 'meetings', from, to] as const,
  missed: [...ROOT, 'missed'] as const,
  team: [...ROOT, 'team'] as const,
  notifications: [...ROOT, 'notifications'] as const,
};

// ---- errors ---------------------------------------------------------------

interface ErrorShape { response?: { status?: number; data?: { code?: string; error?: string; meetingId?: string; details?: { meetingId?: string } } } }

export const errorStatus = (err: unknown): number | null => (err as ErrorShape | null)?.response?.status ?? null;
export const errorCode = (err: unknown): string | null => (err as ErrorShape | null)?.response?.data?.code ?? null;
/** The server's plain message, else a fallback. */
export const errorText = (err: unknown, fallback = 'Something went wrong. Try again.'): string =>
  (err as ErrorShape | null)?.response?.data?.error ?? (err instanceof Error && err.message && !/status code/.test(err.message) ? err.message : fallback);
/** 409 outcome_required may name the meeting that needs its form. */
export const errorMeetingId = (err: unknown): string | null => {
  const d = (err as ErrorShape | null)?.response?.data;
  return d?.meetingId ?? d?.details?.meetingId ?? null;
};

/** What the sales area should show for an error from /api/sales/*. */
export type SalesGate = 'mfa_setup' | 'mfa_verify' | 'no_access' | 'sign_in' | null;
export function gateFor(err: unknown): SalesGate {
  const status = errorStatus(err);
  const code = errorCode(err);
  if (status === 401) return 'sign_in';
  if (status === 403 && code === 'mfa_setup_required') return 'mfa_setup';
  if (status === 403 && code === 'mfa_verification_required') return 'mfa_verify';
  if (status === 403 && (code === 'sales_access_required' || code === 'sales_only')) return 'no_access';
  return null;
}
