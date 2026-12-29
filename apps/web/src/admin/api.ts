import { api } from '@/lib/api';
import type {
  SubscriptionInvoice,
  AdminAiUsageResponse,
  AdminComposeQualityResponse,
  AdminCreateFirmRequest,
  AdminCreateFirmResponse,
  AdminCreateTemplateRequest,
  AdminUpdateBrandingRequest,
  AdminUpdateFirmRequest,
  AdminUpdateFlagsRequest,
  AdminUpdatePlanRequest,
  AdminUpdateTemplateRequest,
  AdminUpdateUserRequest,
  AdminTeamMember,
  AdminUserSummary,
  AuditLogEntry,
  AuditLogQuery,
  DocumentTemplate,
  FeatureFlag,
  FirmBranding,
  FirmDetail,
  FirmPlan,
  FirmSummary,
  FreePlanSwitchState,
  AdminBillingEvent,
  AdminBillingSummary,
  ImpersonationGrant,
  PlatformStats,
  TemplateScope,
  UserStatus,
} from '@lexdraft/types';

export const adminApi = {
  // ---- platform stats ---------------------------------------------------
  stats: () => api.get<PlatformStats>('/admin/stats'),

  // ---- AI token usage ---------------------------------------------------
  aiUsage: (days?: number) =>
    api.get<AdminAiUsageResponse>('/admin/ai-usage', days ? { days } : {}),
  /** From an ISO instant to now (the page's "This month"). */
  aiUsageFrom: (from: string) =>
    api.get<AdminAiUsageResponse>('/admin/ai-usage', { from }),
  composeQuality: (days?: number) =>
    api.get<AdminComposeQualityResponse>('/admin/compose-quality', days ? { days } : {}),

  // ---- firms ------------------------------------------------------------
  listFirms: () => api.get<{ items: FirmSummary[] }>('/admin/firms').then((r) => r.items),
  getFirm:   (id: string) => api.get<FirmDetail>(`/admin/firms/${id}`),
  createFirm: (input: AdminCreateFirmRequest) => api.post<AdminCreateFirmResponse>('/admin/firms', input),
  updateFirm: (id: string, patch: AdminUpdateFirmRequest) => api.patch<FirmSummary>(`/admin/firms/${id}`, patch),
  deleteFirm: (id: string) => api.delete<void>(`/admin/firms/${id}`),
  /** Internal / test account switch: left out of every admin number. */
  setFirmInternal: (id: string, internal: boolean) => api.patch<FirmDetail>(`/admin/firms/${id}/internal`, { internal }),

  // ---- plan / flags / branding -----------------------------------------
  updatePlan:     (id: string, patch: AdminUpdatePlanRequest) => api.patch<FirmPlan>(`/admin/firms/${id}/plan`, patch),
  updateFlags:    (id: string, patch: AdminUpdateFlagsRequest) =>
    api.patch<{ items: FeatureFlag[] }>(`/admin/firms/${id}/flags`, patch).then((r) => r.items),
  updateBranding: (id: string, patch: AdminUpdateBrandingRequest) => api.patch<FirmBranding>(`/admin/firms/${id}/branding`, patch),

  // ---- free launch plan switches --------------------------------------
  billing: () =>
    api.get<{ summary: AdminBillingSummary; events: AdminBillingEvent[] }>('/admin/billing'),
  billingInvoices: () =>
    api.get<{ items: Array<SubscriptionInvoice & { firmId: string; practice: string | null }> }>('/admin/billing/invoices')
      .then((r) => r.items),
  billingInvoicePdf: (id: string) => api.getBlob(`/admin/billing/invoices/${id}/pdf`),
  freePlanSwitches: () =>
    api.get<{ items: FreePlanSwitchState[] }>('/admin/free-plan/switches').then((r) => r.items),
  setFreePlanSwitch: (key: FreePlanSwitchState['key'], enabled: boolean) =>
    api.patch<{ items: FreePlanSwitchState[] }>(`/admin/free-plan/switches/${key}`, { enabled }).then((r) => r.items),

  // ---- users (cross-firm) ----------------------------------------------
  listUsers: (filter: { firmId?: string; status?: UserStatus; q?: string } = {}) =>
    api.get<{ items: AdminUserSummary[] }>('/admin/users', filter as Record<string, unknown>).then((r) => r.items),
  updateUser: (id: string, patch: AdminUpdateUserRequest) => api.patch<AdminUserSummary>(`/admin/users/${id}`, patch),
  deleteUser: (id: string) => api.delete<void>(`/admin/users/${id}`),
  /** Short-lived link to the ID document uploaded on the profile step. */
  idDocumentLink: (id: string) => api.get<{ url: string }>(`/admin/users/${id}/id-document`).then((r) => r.url),
  resetUserPassword: (id: string) => api.post<{ tempPassword: string }>(`/admin/users/${id}/reset-password`),
  resetUserMfa: (id: string) => api.post<{ ok: true; wasEnrolled: boolean }>(`/admin/users/${id}/mfa/reset`),

  // ---- team: who can open /admin (admin-v3-team.md) ----------------------
  listTeam: () => api.get<{ items: AdminTeamMember[] }>('/admin/team').then((r) => r.items),
  grantSuperadmin: (input: { existingEmail: string } | { name: string; loginId: string; password: string }) =>
    api.post<AdminTeamMember>('/admin/team', input),
  revokeSuperadmin: (id: string) => api.post<void>(`/admin/team/${id}/revoke`),

  // ---- impersonation ---------------------------------------------------
  impersonate: (userId: string) => api.post<ImpersonationGrant>(`/admin/impersonate/${userId}`),
  endImpersonation: (targetUserId: string | null) =>
    api.post<void>('/admin/impersonate/end', { targetUserId }),

  // ---- audit log -------------------------------------------------------
  auditLog: (query: AuditLogQuery = {}) =>
    api.get<{ items: AuditLogEntry[] }>('/admin/audit-log', query as Record<string, unknown>).then((r) => r.items),

  // ---- templates -------------------------------------------------------
  listTemplates: (scope?: TemplateScope, firmId?: string) =>
    api.get<{ items: DocumentTemplate[] }>('/admin/templates', { scope, firmId }).then((r) => r.items),
  getTemplate: (id: string) => api.get<DocumentTemplate>(`/admin/templates/${id}`),
  createTemplate: (input: AdminCreateTemplateRequest) => api.post<DocumentTemplate>('/admin/templates', input),
  updateTemplate: (id: string, patch: AdminUpdateTemplateRequest) => api.patch<DocumentTemplate>(`/admin/templates/${id}`, patch),
  deleteTemplate: (id: string) => api.delete<void>(`/admin/templates/${id}`),
};
