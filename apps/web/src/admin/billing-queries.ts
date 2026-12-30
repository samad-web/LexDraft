import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminBillingActivityPage, AdminBillingInvoicePage, AdminComplimentaryList, AdminFirmBillingTimeline,
  BillingActivityQuery, ComplimentaryGrantRequest, ComplimentaryGrantResponse, ComplimentaryUpdateRequest,
} from '@lexdraft/types';
import { api } from '@/lib/api';
import { fmtAdminDateTime, fmtAdminDay, isDateOnly } from './dates';

// Billing ledger + free (complimentary) accounts (razorpay-billing.md,
// complimentary-accounts.md). Kept apart from queries.ts.

/** Drops empty filters so the URL stays short and the cache key stable. */
function params(q: BillingActivityQuery): Record<string, unknown> {
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '' && v !== 'all'));
}

export const billingLedgerApi = {
  activity: (q: BillingActivityQuery) => api.get<AdminBillingActivityPage>('/admin/billing/ledger', params(q)),
  invoices: (q: BillingActivityQuery) => api.get<AdminBillingInvoicePage>('/admin/billing/ledger/invoices', params(q)),
  firmTimeline: (firmId: string) => api.get<AdminFirmBillingTimeline>(`/admin/billing/ledger/firms/${firmId}`),
  complimentary: () => api.get<AdminComplimentaryList>('/admin/complimentary'),
  grant: (body: ComplimentaryGrantRequest) => api.post<ComplimentaryGrantResponse>('/admin/complimentary', body),
  updateComp: (firmId: string, body: ComplimentaryUpdateRequest) =>
    api.patch<{ until: string | null; creditsPerMonth: number | null }>(`/admin/complimentary/${firmId}`, body),
  endComp: (firmId: string, reason: string) => api.post<{ endedAt: string }>(`/admin/complimentary/${firmId}/end`, { reason }),
  setTaskDone: (id: string, done: boolean) => api.patch<void>(`/admin/sales/tasks/${id}`, { done }),
};

export function useBillingActivity(q: Omit<BillingActivityQuery, 'before'>) {
  return useInfiniteQuery({
    queryKey: ['admin', 'billing', 'ledger', q],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => billingLedgerApi.activity({ ...q, before: pageParam }),
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function useBillingInvoices(q: Omit<BillingActivityQuery, 'before' | 'status'>) {
  return useInfiniteQuery({
    queryKey: ['admin', 'billing', 'ledger-invoices', q],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => billingLedgerApi.invoices({ ...q, before: pageParam }),
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export const useFirmBillingTimeline = (firmId: string) =>
  useQuery({ queryKey: ['admin', 'firm-billing-timeline', firmId], queryFn: () => billingLedgerApi.firmTimeline(firmId) });

export const useComplimentary = () => useQuery({ queryKey: ['admin', 'complimentary'], queryFn: billingLedgerApi.complimentary });

/** Any change to a free account touches billing, firms, overview and sales tasks: refresh all admin data. */
function useAdminMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin'] }); // includes ['admin', 'sales', …]
    },
  });
}

export const useGrantComplimentary = () => useAdminMutation(billingLedgerApi.grant);
export const useUpdateComplimentary = () =>
  useAdminMutation((a: { firmId: string; body: ComplimentaryUpdateRequest }) => billingLedgerApi.updateComp(a.firmId, a.body));
export const useEndComplimentary = () =>
  useAdminMutation((a: { firmId: string; reason: string }) => billingLedgerApi.endComp(a.firmId, a.reason));
export const useCompTaskDone = () =>
  useAdminMutation((a: { id: string; done: boolean }) => billingLedgerApi.setTaskDone(a.id, a.done));

// ---- formatting shared by the billing pages ----------------------------------

export const inr = (n: number | null | undefined, decimals = true) =>
  n == null ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 })}`;

/** "29 Dec 2026, 8:28 pm" (India time); a date-only "YYYY-MM-DD" shows the day only. */
export const fmtWhen = (iso: string) => (isDateOnly(iso) ? fmtAdminDay(iso) : fmtAdminDateTime(iso));

/** "29 Dec 2026": the India day, never a time. */
export const fmtDay = (iso: string) => fmtAdminDay(iso);

/** Today in India as YYYY-MM-DD. */
export function istDay(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
