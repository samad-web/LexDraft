import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from './api';
import type {
  AdminCreateFirmRequest,
  AdminCreateTemplateRequest,
  AdminUpdateBrandingRequest,
  AdminUpdateFirmRequest,
  AdminUpdateFlagsRequest,
  AdminUpdatePlanRequest,
  AdminUpdateTemplateRequest,
  AdminUpdateUserRequest,
  AuditLogQuery,
  FreePlanSwitchState,
  TemplateScope,
  UserStatus,
} from '@lexdraft/types';

export const adminKeys = {
  stats: ['admin', 'stats'] as const,
  aiUsage: (range: number | 'month') => ['admin', 'ai-usage', range] as const,
  composeQuality: (days: number) => ['admin', 'compose-quality', days] as const,
  firms: ['admin', 'firms'] as const,
  firm: (id: string) => ['admin', 'firm', id] as const,
  users: (q: object) => ['admin', 'users', q] as const,
  audit: (q: object) => ['admin', 'audit', q] as const,
  templates: (scope?: TemplateScope, firmId?: string) => ['admin', 'templates', scope, firmId] as const,
  freePlanSwitches: ['admin', 'free-plan-switches'] as const,
  billing: ['admin', 'billing'] as const,
  team: ['admin', 'team'] as const,
};

// ---- team (admin-v3-team.md) ------------------------------------------------

export const useTeam = () => useQuery({ queryKey: adminKeys.team, queryFn: adminApi.listTeam });

export function useGrantSuperadmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adminApi.grantSuperadmin,
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.team }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); },
  });
}

export function useRevokeSuperadmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: adminApi.revokeSuperadmin,
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.team }); qc.invalidateQueries({ queryKey: ['admin', 'users'] }); },
  });
}

// ---- queries ---------------------------------------------------------------

export const usePlatformStats = () =>
  useQuery({ queryKey: adminKeys.stats, queryFn: adminApi.stats });

/** `range`: last N days, or 'month' = this UTC month so far (same window as the AI spend card). */
export const useAiUsage = (range: number | 'month') =>
  useQuery({
    queryKey: adminKeys.aiUsage(range),
    queryFn: () => (range === 'month' ? adminApi.aiUsageFrom(monthStartUtcIso()) : adminApi.aiUsage(range)),
  });

/** First instant of the current UTC month, ISO (Anthropic bills by UTC month). */
export function monthStartUtcIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

export const useComposeQuality = (days: number) =>
  useQuery({ queryKey: adminKeys.composeQuality(days), queryFn: () => adminApi.composeQuality(days) });

export const useFirms = () =>
  useQuery({ queryKey: adminKeys.firms, queryFn: adminApi.listFirms });

export const useFirm = (id: string | undefined) =>
  useQuery({ queryKey: adminKeys.firm(id ?? ''), queryFn: () => adminApi.getFirm(id!), enabled: !!id });

export const useAdminUsers = (filter: { firmId?: string; status?: UserStatus; q?: string } = {}) =>
  useQuery({ queryKey: adminKeys.users(filter), queryFn: () => adminApi.listUsers(filter) });

export const useAdminBilling = () =>
  useQuery({ queryKey: adminKeys.billing, queryFn: adminApi.billing, refetchInterval: 60_000 });

export const useAdminInvoices = () =>
  useQuery({ queryKey: [...adminKeys.billing, 'invoices'], queryFn: adminApi.billingInvoices });

export const useFreePlanSwitches = () =>
  useQuery({ queryKey: adminKeys.freePlanSwitches, queryFn: adminApi.freePlanSwitches });

export const useAuditLog = (query: AuditLogQuery = {}) =>
  useQuery({ queryKey: adminKeys.audit(query), queryFn: () => adminApi.auditLog(query) });

export const useTemplates = (scope?: TemplateScope, firmId?: string) =>
  useQuery({ queryKey: adminKeys.templates(scope, firmId), queryFn: () => adminApi.listTemplates(scope, firmId) });

// ---- mutations -------------------------------------------------------------

export function useCreateFirm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreateFirmRequest) => adminApi.createFirm(input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firms }); qc.invalidateQueries({ queryKey: adminKeys.stats }); },
  });
}

export function useUpdateFirm(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AdminUpdateFirmRequest) => adminApi.updateFirm(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firms }); qc.invalidateQueries({ queryKey: adminKeys.firm(id) }); },
  });
}

export function useDeleteFirm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteFirm(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firms }); qc.invalidateQueries({ queryKey: adminKeys.stats }); },
  });
}

export function useUpdatePlan(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AdminUpdatePlanRequest) => adminApi.updatePlan(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firm(id) }); qc.invalidateQueries({ queryKey: adminKeys.firms }); qc.invalidateQueries({ queryKey: adminKeys.stats }); },
  });
}

/** Mark / unmark a firm as an internal / test account. Every admin number changes, so refresh them all. */
export function useSetFirmInternal(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (internal: boolean) => adminApi.setFirmInternal(id, internal),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin'] }); },
  });
}

export function useUpdateFlags(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AdminUpdateFlagsRequest) => adminApi.updateFlags(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firm(id) }); },
  });
}

export function useUpdateBranding(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: AdminUpdateBrandingRequest) => adminApi.updateBranding(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: adminKeys.firm(id) }); },
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AdminUpdateUserRequest }) => adminApi.updateUser(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); qc.invalidateQueries({ queryKey: ['admin', 'firm'] }); },
  });
}

export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteUser(id),
    // The firm goes too when the user was its only member.
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); qc.invalidateQueries({ queryKey: adminKeys.firms }); qc.invalidateQueries({ queryKey: adminKeys.stats }); },
  });
}

export function useSetFreePlanSwitch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, enabled }: { key: FreePlanSwitchState['key']; enabled: boolean }) => adminApi.setFreePlanSwitch(key, enabled),
    onSuccess: (items) => { qc.setQueryData(adminKeys.freePlanSwitches, items); },
  });
}

/** Free plan on/off for one account's firm, from the users directory. */
export function useSetFirmFreePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ firmId, freePlan }: { firmId: string; freePlan: boolean }) =>
      adminApi.updatePlan(firmId, freePlan ? { freePlan } : { freePlan, status: 'active' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); qc.invalidateQueries({ queryKey: ['admin', 'firm'] }); },
  });
}

export function useResetPassword() {
  return useMutation({ mutationFn: (id: string) => adminApi.resetUserPassword(id) });
}

/** Clear a user's two-step login (lost phone + backup codes). Audit-logged. */
export function useResetMfa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminApi.resetUserMfa(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'users'] }); },
  });
}

export function useCreateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminCreateTemplateRequest) => adminApi.createTemplate(input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'templates'] }); },
  });
}

export function useUpdateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AdminUpdateTemplateRequest }) => adminApi.updateTemplate(id, patch),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'templates'] }); },
  });
}

export function useDeleteTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminApi.deleteTemplate(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin', 'templates'] }); },
  });
}
