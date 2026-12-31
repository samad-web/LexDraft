import { useQuery } from '@tanstack/react-query';
import type { FirmDashboardSummary } from '@lexdraft/types';
import { api } from '@/lib/api';

/**
 * Firm-wide summary (needs firm.dashboard.view). Pass enabled=false when the
 * caller knows it will not be shown, so Home does not ask for it and get a
 * 403 for every advocate without that right.
 */
export function useFirmDashboard(enabled = true) {
  return useQuery({
    queryKey: ['firm', 'dashboard'],
    queryFn: () => api.get<FirmDashboardSummary>('/firm/dashboard'),
    enabled,
  });
}
