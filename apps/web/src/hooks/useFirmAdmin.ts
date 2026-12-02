import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuditLogEntry,
  FirmManagedUser,
  FirmUpdateUserRequest,
  MeFeaturesResponse,
  PracticeGroup,
  Role,
} from '@lexdraft/types';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';

/** Resolved feature set for the current session (spec §9, §5). */
// Court Mode: the last feature list is remembered on the device (per user), so
// opening the app with no signal shows the same menu and pages as online
// instead of "locked". It is a list of feature names, not client data.
const FEATURES_KEY = 'difai-me-features';
export function rememberedFeatures(userId: string | undefined): MeFeaturesResponse | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(FEATURES_KEY) ?? 'null') as { userId: string; data: MeFeaturesResponse } | null;
    return saved && userId && saved.userId === userId ? saved.data : undefined;
  } catch { return undefined; }
}

export function useMeFeatures() {
  const userId = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['me', 'features'],
    queryFn: async () => {
      const data = await api.get<MeFeaturesResponse>('/me/features');
      try { if (userId) localStorage.setItem(FEATURES_KEY, JSON.stringify({ userId, data })); } catch { /* storage full */ }
      return data;
    },
    initialData: () => rememberedFeatures(userId),
    initialDataUpdatedAt: 0, // still refreshed from the server whenever online
    staleTime: 5 * 60_000,
  });
}

/** Convenience: returns true when the current session has the named feature. */
export function useCan(feature: string): boolean {
  const q = useMeFeatures();
  return Boolean(q.data?.features?.includes(feature));
}

export function useFirmUsers() {
  return useQuery({
    queryKey: ['firm', 'users'],
    queryFn: () => api.get<{ items: FirmManagedUser[] }>('/firm/users'),
    select: (r) => r.items,
  });
}

export function useFirmRoles() {
  return useQuery({
    queryKey: ['firm', 'roles'],
    queryFn: () => api.get<{ items: Role[] }>('/firm/roles'),
    select: (r) => r.items,
  });
}

export function useFirmPracticeGroups() {
  return useQuery({
    queryKey: ['firm', 'practice-groups'],
    queryFn: () => api.get<{ items: PracticeGroup[] }>('/firm/practice-groups'),
    select: (r) => r.items,
  });
}

export function useFirmAudit() {
  return useQuery({
    queryKey: ['firm', 'audit'],
    queryFn: () => api.get<{ items: AuditLogEntry[] }>('/firm/audit'),
    select: (r) => r.items,
  });
}

export function useUpdateFirmUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: FirmUpdateUserRequest }) =>
      api.patch<FirmManagedUser>(`/firm/users/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['firm', 'users'] });
      qc.invalidateQueries({ queryKey: ['firm', 'audit'] });
    },
  });
}

