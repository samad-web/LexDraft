import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AutomationRule, AutomationRuleInput, FlowGraph, FlowRunSummary, FlowSettings, FlowStepRecord, SalesBoardColumn, SalesCallOutcome, SalesLead,
  SalesLeadDetail, SalesLeadInput, SalesLeadList, SalesLeadListQuery, SalesLeadPatch, SalesMessagePreview, SalesMeta, SalesNotification, SalesSettings, SalesStage, SalesTask,
  SalesTemplate, SalesTemplateInput, WaFlow, WaFlowInput, WasiTemplateInfo,
} from '@lexdraft/types';
import { api } from '@/lib/api';

// Sales pipeline, automations and WhatsApp flows (build-docs/features/sales-pipeline.md).
// Superadmin only: every call goes to /admin/sales.

const B = '/admin/sales';

export const salesApi = {
  meta: () => api.get<SalesMeta>(`${B}/meta`),
  settings: () => api.get<SalesSettings>(`${B}/settings`),
  updateSettings: (patch: { sendMode: 'simulated' | 'live' }) => api.patch<SalesSettings>(`${B}/settings`, patch),

  board: (mine: boolean) => api.get<SalesBoardColumn[]>(`${B}/board`, mine ? { mine: '1' } : undefined),
  search: (q: string) => api.get<SalesLead[]>(`${B}/leads`, { q, limit: 30 }),
  createLead: (body: SalesLeadInput) => api.post<SalesLead>(`${B}/leads`, body),
  lead: (id: string) => api.get<SalesLeadDetail>(`${B}/leads/${id}`),
  updateLead: (id: string, patch: SalesLeadPatch) => api.patch<SalesLead>(`${B}/leads/${id}`, patch),
  deleteLead: (id: string) => api.delete<void>(`${B}/leads/${id}`),
  moveStage: (id: string, body: { stage: SalesStage; lostReason?: string | null; dealValue?: number | null }) =>
    api.post<SalesLead>(`${B}/leads/${id}/stage`, body),
  logContact: (id: string, note: string, more: { outcome?: SalesCallOutcome; nextFollowUpAt?: string | null } = {}) =>
    api.post<SalesLead>(`${B}/leads/${id}/contact`, { note, ...more }),
  leadList: (q: SalesLeadListQuery) => api.get<SalesLeadList>(`${B}/lead-list`, q as Record<string, unknown>),
  preview: (id: string, body: { templateKey?: string | null; text?: string | null }) => api.post<SalesMessagePreview>(`${B}/leads/${id}/preview`, body),
  sentByHand: (id: string, body: { body: string; templateKey?: string | null }) => api.post<SalesLead>(`${B}/leads/${id}/sent-by-hand`, body),
  addNote: (id: string, note: string) => api.post<void>(`${B}/leads/${id}/notes`, { note }),
  sendMessage: (id: string, body: { templateKey?: string | null; text?: string | null }) =>
    api.post<{ status: string }>(`${B}/leads/${id}/messages`, body),
  startFlowForLead: (id: string, flowId: string) => api.post<{ started: number; skipped: number }>(`${B}/leads/${id}/flows`, { flowId }),

  tasks: (mine: boolean, done = false) => api.get<SalesTask[]>(`${B}/tasks`, { ...(mine ? { mine: '1' } : {}), ...(done ? { done: '1' } : {}) }),
  setTaskDone: (id: string, done: boolean) => api.patch<void>(`${B}/tasks/${id}`, { done }),
  notifications: () => api.get<SalesNotification[]>(`${B}/notifications`),
  markRead: (ids: string[] | 'all') => api.post<void>(`${B}/notifications/read`, { ids }),
  runs: (flowId?: string) => api.get<FlowRunSummary[]>(`${B}/runs`, flowId ? { flowId } : undefined),
  runSteps: (id: string) => api.get<FlowStepRecord[]>(`${B}/runs/${id}/steps`),
  stopRun: (id: string) => api.post<{ stopped: boolean }>(`${B}/runs/${id}/stop`),

  rules: () => api.get<AutomationRule[]>(`${B}/automations`),
  createRule: (body: AutomationRuleInput) => api.post<AutomationRule>(`${B}/automations`, body),
  updateRule: (id: string, patch: Partial<AutomationRuleInput>) => api.patch<AutomationRule>(`${B}/automations/${id}`, patch),
  deleteRule: (id: string) => api.delete<void>(`${B}/automations/${id}`),
  ruleReach: (id: string) => api.get<{ leads: number | null }>(`${B}/automations/${id}/reach`),

  templates: () => api.get<SalesTemplate[]>(`${B}/templates`),
  wasiTemplates: () => api.get<WasiTemplateInfo[]>(`${B}/wasi-templates`),
  createTemplate: (body: SalesTemplateInput) => api.post<SalesTemplate>(`${B}/templates`, body),
  updateTemplate: (id: string, patch: Partial<Omit<SalesTemplateInput, 'key'>>) => api.patch<SalesTemplate>(`${B}/templates/${id}`, patch),
  deleteTemplate: (id: string) => api.delete<void>(`${B}/templates/${id}`),
  testTemplate: (id: string, body: { phone: string; asWasiTemplate: boolean }) => api.post<{ body: string }>(`${B}/templates/${id}/test`, body),
  /** Sends the template to Meta for approval through Wasi (the nurture v2 work adds this endpoint). */
  submitApproval: (id: string) => api.post<SalesTemplate>(`${B}/templates/${id}/submit-approval`),
  /** Reads the template's Meta status again from Wasi (the nurture v2 work adds this endpoint). */
  approvalStatus: (id: string) => api.get<SalesTemplate>(`${B}/templates/${id}/approval-status`),

  flows: () => api.get<WaFlow[]>(`${B}/flows`),
  flow: (id: string) => api.get<WaFlow>(`${B}/flows/${id}`),
  createFlow: (body: WaFlowInput) => api.post<WaFlow>(`${B}/flows`, body),
  updateFlow: (id: string, patch: { name?: string; description?: string | null; graph?: FlowGraph; settings?: Partial<FlowSettings>; active?: boolean }) =>
    api.patch<WaFlow>(`${B}/flows/${id}`, patch),
  deleteFlow: (id: string) => api.delete<void>(`${B}/flows/${id}`),
  flowProblems: (id: string) => api.get<{ problems: string[] }>(`${B}/flows/${id}/problems`),
  startFlow: (id: string, leadIds: string[]) => api.post<{ started: number; skipped: number }>(`${B}/flows/${id}/start`, { leadIds }),
  /** "Test on my phone": the whole flow on the admin's own number, now (it runs on in the background). */
  testFlow: (id: string, body: { phone: string; ownNumber: true; facts?: FlowTestFacts; replyWaitSeconds?: number }) =>
    api.post<FlowTestStart>(`${B}/flows/${id}/test-run`, body),
};

/** Which branches a flow test takes (overrides the lead's own facts). */
export interface FlowTestFacts {
  accountType?: 'advocate' | 'chambers' | 'firm' | 'student' | null;
  channel?: string | null;
  topic?: string | null;
  hasDemo?: boolean;
  drafts?: number;
  draftsSincePaid?: number;
}
export interface FlowTestStart { runId: string; leadId: string; leadCode: string; leadCreated: boolean }

const ROOT = ['admin', 'sales'] as const;
export const salesKeys = {
  root: ROOT,
  meta: [...ROOT, 'meta'] as const,
  settings: [...ROOT, 'settings'] as const,
  board: (mine: boolean) => [...ROOT, 'board', mine] as const,
  boardAll: [...ROOT, 'board'] as const,
  search: (q: string) => [...ROOT, 'search', q] as const,
  list: (q: SalesLeadListQuery) => [...ROOT, 'list', q] as const,
  listAll: [...ROOT, 'list'] as const,
  preview: (id: string, key: string) => [...ROOT, 'preview', id, key] as const,
  lead: (id: string) => [...ROOT, 'lead', id] as const,
  leadAll: [...ROOT, 'lead'] as const,
  tasks: (mine: boolean, done: boolean) => [...ROOT, 'tasks', mine, done] as const,
  tasksAll: [...ROOT, 'tasks'] as const,
  notifications: [...ROOT, 'notifications'] as const,
  runs: (flowId?: string) => [...ROOT, 'runs', flowId ?? 'all'] as const,
  runsAll: [...ROOT, 'runs'] as const,
  runSteps: (id: string) => [...ROOT, 'run-steps', id] as const,
  rules: [...ROOT, 'rules'] as const,
  templates: [...ROOT, 'templates'] as const,
  wasiTemplates: [...ROOT, 'wasi-templates'] as const,
  flows: [...ROOT, 'flows'] as const,
  flow: (id: string) => [...ROOT, 'flow', id] as const,
};

/** True when the server has no such endpoint yet (404). */
export const isNotFound = (err: unknown) => (err as { response?: { status?: number } })?.response?.status === 404;

/** Error text the API sent ({ error }), else a fallback. */
export const errorText = (err: unknown, fallback = 'Something went wrong') =>
  (err instanceof Error && err.message) || fallback;

/** Problems list from a 400 "Fix this before switching the flow on" answer. */
export function problemsFrom(err: unknown): string[] {
  const details = (err as { response?: { data?: { details?: { problems?: unknown } } } })?.response?.data?.details;
  return Array.isArray(details?.problems) ? details.problems.map(String) : [];
}

export const useSalesMeta = () => useQuery({ queryKey: salesKeys.meta, queryFn: salesApi.meta, staleTime: 5 * 60_000 });
export const useSalesSettings = () => useQuery({ queryKey: salesKeys.settings, queryFn: salesApi.settings });
export const useBoard = (mine: boolean) => useQuery({ queryKey: salesKeys.board(mine), queryFn: () => salesApi.board(mine), refetchInterval: 60_000 });
export const useLeadSearch = (q: string) =>
  useQuery({ queryKey: salesKeys.search(q), queryFn: () => salesApi.search(q), enabled: q.trim().length >= 2 });
export const useLeadList = (q: SalesLeadListQuery) =>
  useQuery({ queryKey: salesKeys.list(q), queryFn: () => salesApi.leadList(q), placeholderData: (prev) => prev, refetchInterval: 60_000 });
/** A template or own words filled in for the lead, with the reason Send now is off (24-hour rule). */
export const useMessagePreview = (leadId: string, input: { templateKey?: string | null; text?: string | null }, enabled: boolean) =>
  useQuery({
    queryKey: salesKeys.preview(leadId, input.templateKey ? `t:${input.templateKey}` : `x:${input.text ?? ''}`),
    queryFn: () => salesApi.preview(leadId, input),
    enabled, staleTime: 30_000, retry: false,
  });
export const useLead = (id: string | null) =>
  useQuery({ queryKey: salesKeys.lead(id ?? ''), queryFn: () => salesApi.lead(id!), enabled: !!id });
export const useTasks = (mine: boolean, done = false) =>
  useQuery({ queryKey: salesKeys.tasks(mine, done), queryFn: () => salesApi.tasks(mine, done) });
export const useNotifications = () =>
  useQuery({ queryKey: salesKeys.notifications, queryFn: salesApi.notifications, refetchInterval: 60_000 });
export const useRuns = (flowId?: string) => useQuery({ queryKey: salesKeys.runs(flowId), queryFn: () => salesApi.runs(flowId) });
export const useRunSteps = (id: string | null) =>
  useQuery({ queryKey: salesKeys.runSteps(id ?? ''), queryFn: () => salesApi.runSteps(id!), enabled: !!id });
export const useRules = () => useQuery({ queryKey: salesKeys.rules, queryFn: salesApi.rules });
export const useSalesTemplates = () => useQuery({ queryKey: salesKeys.templates, queryFn: salesApi.templates });
export const useWasiTemplates = (enabled: boolean) =>
  useQuery({ queryKey: salesKeys.wasiTemplates, queryFn: salesApi.wasiTemplates, enabled, retry: false, staleTime: 5 * 60_000 });
export const useFlows = () => useQuery({ queryKey: salesKeys.flows, queryFn: salesApi.flows });
export const useFlow = (id: string) => useQuery({ queryKey: salesKeys.flow(id), queryFn: () => salesApi.flow(id) });

/** A mutation that refreshes the given query groups when it succeeds. */
export function useSalesMutation<TVars, TOut>(fn: (v: TVars) => Promise<TOut>, invalidate: ReadonlyArray<readonly unknown[]>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(invalidate.map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

/** Everything that shows a lead: the board, search results, the open lead, tasks. */
export const LEAD_VIEWS = [salesKeys.boardAll, salesKeys.leadAll, [...ROOT, 'search'], salesKeys.listAll, salesKeys.tasksAll, salesKeys.runsAll] as const;
