import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SalesBoardColumn, SalesLead, SalesLeadInternalReason } from '@lexdraft/types';
import { api } from '@/lib/api';
import { LEAD_VIEWS, salesKeys } from '../../sales-queries';

// Internal / test leads (admin accuracy, migration 0162): hidden from the board
// and the leads list by default, and a switch on the lead panel. Kept apart from
// sales-queries.ts.

/** The board, with internal / test leads only when `showInternal` (under the same 'board' key, so moves refresh it). */
export const useBoardInternal = (mine: boolean, showInternal: boolean) => useQuery({
  queryKey: [...salesKeys.board(mine), showInternal ? 'internal' : 'real'] as const,
  queryFn: () => api.get<SalesBoardColumn[]>('/admin/sales/board', { ...(mine ? { mine: '1' } : {}), ...(showInternal ? { internal: 'show' } : {}) }),
  refetchInterval: 60_000,
});

/** Mark / unmark a lead "Internal / test" (superadmin, audited lead.internal). */
export function useSetLeadInternal(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (internal: boolean) => api.patch<SalesLead>(`/admin/sales/leads/${leadId}/internal`, { internal }),
    onSuccess: () => Promise.all([
      ...LEAD_VIEWS.map((queryKey) => qc.invalidateQueries({ queryKey })),
      qc.invalidateQueries({ queryKey: ['admin', 'command-center'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'analytics'] }),
    ]),
  });
}

/** Why a lead is left out automatically, in words. */
export const LEAD_INTERNAL_REASON: Record<SalesLeadInternalReason, string> = {
  marked: 'marked by hand',
  account: 'their DifAi account is internal / test',
  company_email: 'a company email address (difai.in, sirahdigital.in)',
  test_list: 'on the test email / phone list',
  demo: 'booked through an internal / test demo booking',
};

/** Why a demo booking is left out automatically, in words. */
export const DEMO_INTERNAL_REASON: Record<string, string> = {
  marked: 'marked by hand',
  company_email: 'a company email address (difai.in, sirahdigital.in)',
  test_list: 'on the test email / phone list',
  account: 'the email belongs to an internal / test account',
};
