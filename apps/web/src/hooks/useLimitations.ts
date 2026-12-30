import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  Limitation,
  LimitationCalculateRequest,
  LimitationCalculation,
  LimitationFilingType,
} from '@lexdraft/types';
import { api } from '@/lib/api';
import { localCalc } from '@/lib/court/calculators';
import { refreshMatterData } from '@/lib/refresh';
import { useAuthStore } from '@/store/auth';

/**
 * Public shape of a saved limitation row. Mirrors @lexdraft/types' Limitation
 * but tacks on the statute-aware metadata (migration 0022) the server now
 * returns. Defined locally so we don't have to round-trip a shared-types PR.
 */
export interface LimitationRow extends Limitation {
  matterType?: string | null;
  basisStatute?: string | null;
  basisSection?: string | null;
  computedFrom?: string | null;
}

/** `caseId` (from Limitation): the case picked for the deadline. The server
 *  files it to that case and uses the case's title; without it the deadline
 *  is linked by CNR / name, as before. */
export interface CreateLimitationInput extends Omit<Limitation, 'id' | 'daysRemaining'> {
  matterType?: string;
  basisStatute?: string;
  basisSection?: string;
  computedFrom?: string;
}

export interface LimitationRule {
  matterType: string;
  statute: string;
  section: string;
  periodMonths: number;
  periodDays?: number;
  computedFrom: string;
  notes?: string;
}

export interface ComputeDeadlineResult {
  matterType: string;
  basisStatute: string;
  basisSection: string;
  deadline: string;
  daysRemaining: number;
  computedFrom: string;
  notes?: string;
}

export function useLimitations(opts: { enabled?: boolean } = {}) {
  // A sign-in that ran out: the saved list can't load; the calculator still works.
  const signInAgain = useAuthStore((s) => s.signInAgain);
  return useQuery({
    queryKey: ['limitations'],
    queryFn: () => api.get<{ items: LimitationRow[] }>('/limitations'),
    select: (r) => r.items,
    enabled: (opts.enabled ?? true) && !signInAgain,
  });
}

export function useCreateLimitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateLimitationInput) =>
      api.post<LimitationRow>('/limitations', input),
    onSuccess: () => refreshMatterData(qc),
  });
}

/** Edit a saved deadline. Statute fields can be cleared with null. */
export type UpdateLimitationInput = Partial<
  Omit<CreateLimitationInput, 'matterType' | 'basisStatute' | 'basisSection' | 'computedFrom'>
> & {
  matterType?: string | null;
  basisStatute?: string | null;
  basisSection?: string | null;
  computedFrom?: string | null;
};

export function useUpdateLimitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateLimitationInput }) =>
      api.patch<LimitationRow>(`/limitations/${id}`, patch),
    onSuccess: () => refreshMatterData(qc),
  });
}

export function useDeleteLimitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/limitations/${id}`),
    onSuccess: () => refreshMatterData(qc),
  });
}

export function useLimitationFilingTypes() {
  return useQuery({
    queryKey: ['limitations', 'calculator', 'types'],
    // court-mode-calculators: computed on the device, so it works offline.
    queryFn: async () => localCalc.filingTypes() as unknown as { items: LimitationFilingType[] },
    networkMode: 'always',
    select: (r) => r.items,
    // Catalog is static - refresh once per session, not on focus.
    staleTime: 60 * 60 * 1000,
  });
}

export function useCalculateLimitation() {
  return useMutation({
    mutationFn: async (input: LimitationCalculateRequest) => localCalc.calculate(input as never) as unknown as LimitationCalculation,
    meta: { offline: true },
  });
}

// ---- Matter-type rules (statute-aware engine, migration 0022) -------------

export function useLimitationRules() {
  return useQuery({
    queryKey: ['limitations', 'rules'],
    queryFn: async () => localCalc.rules() as unknown as { items: LimitationRule[] },
    networkMode: 'always',
    select: (r) => r.items,
    // Rules are curated static data - cache aggressively.
    staleTime: 60 * 60 * 1000,
  });
}

export function useComputeFromRule() {
  return useMutation({
    mutationFn: async (input: { matterType: string; computedFrom: string }) => localCalc.computeDeadline(input) as unknown as ComputeDeadlineResult,
    meta: { offline: true },
  });
}
