import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Expense } from '@lexdraft/types';
import { api } from '@/lib/api';
import { refreshBillingData } from '@/lib/refresh';

export type ExpenseInput = Omit<Expense, 'id' | 'caseId'>;

export function useExpenses() {
  return useQuery({
    queryKey: ['expenses'],
    queryFn: () => api.get<{ items: Expense[] }>('/expenses'),
    select: (r) => r.items,
  });
}

export function useCreateExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ExpenseInput) => api.post<Expense>('/expenses', input),
    onSuccess: () => refreshBillingData(qc),
  });
}

export function useUpdateExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<ExpenseInput> }) =>
      api.patch<Expense>(`/expenses/${id}`, patch),
    onSuccess: () => refreshBillingData(qc),
  });
}

export function useDeleteExpense() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/expenses/${id}`),
    onSuccess: () => refreshBillingData(qc),
  });
}
