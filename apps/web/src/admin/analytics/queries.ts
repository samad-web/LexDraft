import { useQuery } from '@tanstack/react-query';
import type { AdminAnalyticsOverview, AdminCommandCenter, AdminLiveNow, AnalyticsFilter, CommandBucket } from '@lexdraft/types';
import { api } from '@/lib/api';

// /admin/analytics/* comes from the analytics release (admin-analytics.md).
// Until that is live the API answers 404: the views then show "tracking
// starts after the next update" instead of an error.

const status = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status;

/** True when the endpoint is not there yet (404 / 501), not a real failure. */
export const isNotReady = (err: unknown) => status(err) === 404 || status(err) === 501;

const retry = (count: number, err: unknown) => !isNotReady(err) && status(err) !== 403 && count < 2;

export const analyticsKeys = {
  overview: (f: AnalyticsFilter) => ['admin', 'analytics', 'overview', f] as const,
  live: ['admin', 'analytics', 'live'] as const,
  command: ['admin', 'command-center'] as const,
};

export const useAnalyticsOverview = (filter: AnalyticsFilter) =>
  useQuery({
    queryKey: analyticsKeys.overview(filter),
    queryFn: () => api.get<AdminAnalyticsOverview>('/admin/analytics/overview', filter as unknown as Record<string, unknown>),
    retry,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

/** Polls every `everyMs` while the tab is visible (react-query pauses in hidden tabs). */
export const useLiveNow = (everyMs = 30_000) =>
  useQuery({
    queryKey: analyticsKeys.live,
    queryFn: () => api.get<AdminLiveNow>('/admin/analytics/live'),
    retry,
    refetchInterval: (q) => (isNotReady(q.state.error) ? false : everyMs),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

/** One to-do bucket in full, for Billing ?focus= (same rule and count as the Overview card). */
export const useCommandBucket = (key: 'payment_problems' | 'plans_ending' | 'payment_not_reflected' | null) =>
  useQuery({
    queryKey: [...analyticsKeys.command, 'bucket', key] as const,
    queryFn: () => api.get<CommandBucket>(`/admin/command-center/bucket/${key}`),
    enabled: !!key,
    retry,
    staleTime: 60_000,
  });

export const useCommandCenter = () =>
  useQuery({
    queryKey: analyticsKeys.command,
    queryFn: () => api.get<AdminCommandCenter>('/admin/command-center'),
    retry,
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });
