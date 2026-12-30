import { useQuery } from '@tanstack/react-query';
import type { AdminAiUsageResponse } from '@lexdraft/types';
import { api } from '@/lib/api';
import { monthStartUtcIso } from '../queries';

/**
 * The AI usage page's report (GET /admin/ai-usage). Internal / test accounts are
 * left out unless `includeInternal` (admin-accuracy.md); their total comes back
 * apart (`internalLeftOut`). `range`: last N days, or 'month' = this UTC month so
 * far (the AI spend card's window).
 */
export function useAiUsageReport(range: number | 'month', includeInternal: boolean) {
  return useQuery({
    queryKey: ['admin', 'ai-usage', range, includeInternal ? 'internal' : 'real'],
    queryFn: () => api.get<AdminAiUsageResponse>('/admin/ai-usage', {
      ...(range === 'month' ? { from: monthStartUtcIso() } : { days: range }),
      ...(includeInternal ? { internal: 'show' } : {}),
    }),
  });
}
