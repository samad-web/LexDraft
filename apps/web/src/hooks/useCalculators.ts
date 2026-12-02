import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { localCalc } from '@/lib/court/calculators';

/**
 * TanStack Query wrappers for the /api/calculators endpoints.
 *
 * The response shapes are mirrored inline here rather than imported from
 * `@lexdraft/types` - the calculator DTOs are intentionally local to the api
 * package for now (see apps/api/src/types/calculators.types.ts), and the
 * orchestrator will lift them into the shared types package once contracts
 * stabilise. Keeping the duplication explicit here is cheaper than a
 * cross-package wire change.
 */

export type VakalatnamaCourtType = 'District Court' | 'High Court' | 'Supreme Court';

/** Advocate sign-off state for a state's figures - unverified until an
 *  advocate confirms the figures against the bare Act / gazette schedule. */
export interface VerificationStatus {
  verified: boolean;
  reviewedBy: string;
  reviewedOn: string;
  source: string;
}

export interface CalculatorStateRef {
  stateCode: string;
  stateName: string;
  courtTypes: VakalatnamaCourtType[];
  instruments: string[];
  verification: VerificationStatus;
}

export interface CourtFeeResult {
  fee: number;
  breakdown: string[];
  notes: string;
  verification: VerificationStatus;
}

export interface StampDutyResult {
  duty: number;
  breakdown: string[];
  notes: string;
  verification: VerificationStatus;
}

export interface VakalatnamaResult {
  text: string;
}

export interface VakalatnamaInput {
  stateCode: string;
  courtType: VakalatnamaCourtType;
  party: string;
  parent: string;
  age: number;
  address: string;
  advocate: string;
  barNo: string;
  court: string;
  city: string;
  respondent?: string;
}

export const calculatorKeys = {
  states: () => ['calculators', 'states'] as const,
  courtFee: (state: string | undefined, value: number | undefined) =>
    ['calculators', 'court-fee', state ?? '', value ?? 0] as const,
  stampDuty: (state: string | undefined, instrument: string | undefined, value: number | undefined) =>
    ['calculators', 'stamp-duty', state ?? '', instrument ?? '', value ?? 0] as const,
};

export function useCalculatorStates() {
  return useQuery({
    queryKey: calculatorKeys.states(),
    // court-mode-calculators: computed on the device, so it works offline.
    queryFn: async () => localCalc.states() as { items: CalculatorStateRef[] },
    networkMode: 'always',
    select: (r) => r.items,
    // The catalogue is static-shaped and changes at deploy time; cache it
    // for the session so flipping between tabs doesn't refetch.
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Court-fee lookup. Skips the network call entirely when either input is
 * missing/invalid so the form can render an empty result panel without
 * showing a spurious error.
 */
export function useCourtFee(params: { state?: string; value?: number }) {
  const enabled = Boolean(params.state) && Number.isFinite(params.value) && (params.value ?? -1) >= 0;
  return useQuery({
    queryKey: calculatorKeys.courtFee(params.state, params.value),
    queryFn: async () => localCalc.courtFee(params.state!, params.value!) as unknown as CourtFeeResult,
    networkMode: 'always',
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useStampDuty(params: { state?: string; instrument?: string; value?: number }) {
  const enabled =
    Boolean(params.state) &&
    Boolean(params.instrument) &&
    Number.isFinite(params.value) &&
    (params.value ?? -1) >= 0;
  return useQuery({
    queryKey: calculatorKeys.stampDuty(params.state, params.instrument, params.value),
    queryFn: async () => localCalc.stampDuty(params.state!, params.instrument!, params.value!) as unknown as StampDutyResult,
    networkMode: 'always',
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Vakalatnama is a POST because the body is too large for a query string and
 *  some address fields legitimately contain `&` / `?`. No caching - every
 *  generation is bespoke. */
export function useGenerateVakalatnama() {
  return useMutation({
    mutationFn: async (input: VakalatnamaInput) => localCalc.vakalatnama(input as never) as unknown as VakalatnamaResult,
    meta: { offline: true },
  });
}
