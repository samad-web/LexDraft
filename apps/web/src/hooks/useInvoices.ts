import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Invoice } from '@lexdraft/types';
import { api } from '@/lib/api';
import { refreshBillingData } from '@/lib/refresh';

/** What the invoice form sends. caseId: the case it bills (null = none). */
export type InvoiceInput = Omit<Invoice, 'id' | 'paidDate'>;

export function useInvoices() {
  return useQuery({
    queryKey: ['invoices'],
    queryFn: () => api.get<{ items: Invoice[] }>('/invoices'),
    select: (r) => r.items,
  });
}

export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InvoiceInput) => api.post<Invoice>('/invoices', input),
    onSuccess: () => refreshBillingData(qc),
  });
}

export function useUpdateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<InvoiceInput> }) =>
      api.patch<Invoice>(`/invoices/${id}`, patch),
    onSuccess: () => refreshBillingData(qc),
  });
}

export function useMarkInvoicePaid() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Invoice>(`/invoices/${id}/mark-paid`, {}),
    onSuccess: () => refreshBillingData(qc),
  });
}

export function useDeleteInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/invoices/${id}`),
    onSuccess: () => refreshBillingData(qc),
  });
}
