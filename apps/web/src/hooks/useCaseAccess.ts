import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

// =============================================================================
// Who can see a case (API migration 0144):
//   - People on this case: GET/POST/DELETE /cases/:id/people
//   - the Private switch: PUT /cases/:id/private   (admins: matter.private)
//   - the firm setting "Advocates see only their own cases":
//     GET/PUT /firm/case-visibility
// The server decides who may change what; canManage / canSetPrivate only
// decide what is shown.
// =============================================================================

export type OnCaseAs = 'lead' | 'collaborator' | 'observer' | 'creator' | 'task';

export interface CasePerson {
  userId: string;
  name: string;
  email: string;
  role: string;
  onCaseAs: OnCaseAs;
  removable: boolean;
}

export interface CasePeople {
  caseId: string;
  isPrivate: boolean;
  canManage: boolean;
  canSetPrivate: boolean;
  people: CasePerson[];
}

export interface CaseVisibilitySetting {
  ownCasesOnly: boolean;
  canManage: boolean;
}

const peopleKey = (caseId: string) => ['cases', caseId, 'people'] as const;

export function useCasePeople(caseId: string | undefined) {
  return useQuery({
    queryKey: peopleKey(caseId ?? ''),
    queryFn: () => api.get<CasePeople>(`/cases/${caseId}/people`),
    enabled: !!caseId,
  });
}

/** After a change: the people list, the case itself (isPrivate) and every
 *  list that depends on who sees what. */
function useRefreshCase(caseId: string) {
  const qc = useQueryClient();
  return (data: CasePeople) => {
    qc.setQueryData(peopleKey(caseId), data);
    qc.invalidateQueries({ queryKey: ['cases'] });
  };
}

export function useAddCasePerson(caseId: string) {
  const refresh = useRefreshCase(caseId);
  return useMutation({
    mutationFn: (userId: string) => api.post<CasePeople>(`/cases/${caseId}/people`, { userId }),
    onSuccess: refresh,
  });
}

export function useRemoveCasePerson(caseId: string) {
  const refresh = useRefreshCase(caseId);
  return useMutation({
    mutationFn: (userId: string) => api.delete<CasePeople>(`/cases/${caseId}/people/${userId}`),
    onSuccess: refresh,
  });
}

export function useSetCasePrivate(caseId: string) {
  const refresh = useRefreshCase(caseId);
  return useMutation({
    mutationFn: (isPrivate: boolean) => api.put<CasePeople>(`/cases/${caseId}/private`, { isPrivate }),
    onSuccess: refresh,
  });
}

export function useCaseVisibility() {
  return useQuery({
    queryKey: ['firm', 'case-visibility'],
    queryFn: () => api.get<CaseVisibilitySetting>('/firm/case-visibility'),
  });
}

export function useSetCaseVisibility() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ownCasesOnly: boolean) => api.put<CaseVisibilitySetting>('/firm/case-visibility', { ownCasesOnly }),
    onSuccess: (data) => {
      qc.setQueryData(['firm', 'case-visibility'], data);
      qc.invalidateQueries({ queryKey: ['cases'] });
    },
  });
}

export const ON_CASE_LABEL: Record<OnCaseAs, string> = {
  lead: 'Lead',
  collaborator: 'Member',
  observer: 'Observer',
  creator: 'Added the case',
  task: 'Has a task on it',
};
