import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesStaffInput, SalesStaffMember, SalesStaffPatch, SalesStaffRemoval, SalesTeamSettings } from '@lexdraft/types';
import { api } from '@/lib/api';

// Sales staff management, owner only (build-docs/features/sales-team.md).
// Server: /api/admin/sales-team (routes/admin-sales-team.routes.ts).

export const salesTeamApi = {
  list: (all: boolean) => api.get<SalesStaffMember[]>('/admin/sales-team/staff', all ? { all: 1 } : {}),
  add: (input: SalesStaffInput) => api.post<SalesStaffMember>('/admin/sales-team/staff', input),
  update: (id: string, patch: SalesStaffPatch) => api.patch<SalesStaffMember>(`/admin/sales-team/staff/${id}`, patch),
  invite: (id: string) => api.post<SalesStaffMember>(`/admin/sales-team/staff/${id}/invite`),
  pause: (id: string) => api.post<SalesStaffMember>(`/admin/sales-team/staff/${id}/pause`),
  resume: (id: string) => api.post<SalesStaffMember>(`/admin/sales-team/staff/${id}/resume`),
  /** Where the open work would go (nothing changes). */
  removal: (id: string) => api.get<SalesStaffRemoval>(`/admin/sales-team/staff/${id}/removal`),
  remove: (id: string) => api.delete<SalesStaffRemoval>(`/admin/sales-team/staff/${id}`),
  settings: () => api.get<SalesTeamSettings>('/admin/sales-team/settings'),
  saveSettings: (s: SalesTeamSettings) => api.put<SalesTeamSettings>('/admin/sales-team/settings', s),
};

export const salesTeamKeys = {
  all: ['admin', 'sales-team'] as const,
  staff: (all: boolean) => ['admin', 'sales-team', 'staff', all] as const,
  settings: ['admin', 'sales-team', 'settings'] as const,
};

export const useSalesStaff = (all: boolean) => useQuery({ queryKey: salesTeamKeys.staff(all), queryFn: () => salesTeamApi.list(all) });
export const useSalesTeamSettings = () => useQuery({ queryKey: salesTeamKeys.settings, queryFn: salesTeamApi.settings });

/** Every change refreshes the staff list and the pipeline's "assign to" list. */
function useStaffMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'sales-team', 'staff'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'sales'] });
    },
  });
}

export const useAddStaff = () => useStaffMutation(salesTeamApi.add);
export const useUpdateStaff = () => useStaffMutation(({ id, patch }: { id: string; patch: SalesStaffPatch }) => salesTeamApi.update(id, patch));
export const useResendInvite = () => useStaffMutation(salesTeamApi.invite);
export const usePauseStaff = () => useStaffMutation(salesTeamApi.pause);
export const useResumeStaff = () => useStaffMutation(salesTeamApi.resume);
export const useRemoveStaff = () => useStaffMutation(salesTeamApi.remove);

export function useSaveSalesTeamSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: salesTeamApi.saveSettings,
    onSuccess: (s) => qc.setQueryData(salesTeamKeys.settings, s),
  });
}
