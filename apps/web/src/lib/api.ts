import axios, { AxiosError } from 'axios';
import { queryClient } from './queryClient';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { nativeErrorCopy } from './play-policy';
import { apiBase } from './origin';
import { noteNetworkTrouble, SLOW_REQUEST_MS } from './connectivity';

interface CapErrorPayload {
  error?: string;
  code?: string;
  cap?: number;
  used?: number;
  resetsAt?: string;
  planTier?: string | null;
  /** 402 credits_exhausted. */
  details?: { balance?: number; needed?: number; resetsAt?: string };
}

// In dev the Vite proxy forwards /api/* to VITE_API_URL (default
// http://localhost:4000) - so an empty baseURL is correct: requests go to the
// current origin and the proxy handles the hop. In prod, set VITE_API_URL to
// your API host (e.g. https://api.lexdraft.io) at build time.
export const apiClient = axios.create({
  baseURL: apiBase(),
  withCredentials: false,
});

// AI calls change the credit balance: refresh the meter after each one.
const AI_PATHS = /\/(drafting|research|matter-chat|matter-intel|mock-arguments|reviews?|diary-assistant|title-reports|firm-formats|credits)\b/;

// court-mode-connectivity: a read still waiting after 5 s means the signal is
// lagging, so check the connection (AI calls are slow by nature: never counted).
type TimedConfig = { slowTimer?: ReturnType<typeof setTimeout> };
const stopTimer = (config: unknown) => {
  const c = config as TimedConfig | undefined;
  if (c?.slowTimer) clearTimeout(c.slowTimer);
};

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers = config.headers ?? {};
    (config.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }
  if ((config.method ?? 'get') === 'get' && !AI_PATHS.test(config.url ?? '')) {
    (config as TimedConfig).slowTimer = setTimeout(noteNetworkTrouble, SLOW_REQUEST_MS);
  }
  return config;
});

apiClient.interceptors.response.use(
  (r) => {
    stopTimer(r.config);
    if (r.config.method === 'post' && AI_PATHS.test(r.config.url ?? '')) {
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
    }
    return r;
  },
  (err: AxiosError<CapErrorPayload>) => {
    stopTimer(err.config);
    // No answer at all (no signal, DNS, refused): check the connection.
    if (!err.response && !axios.isCancel(err)) noteNetworkTrouble();
    const status = err.response?.status;
    const code = err.response?.data?.code ?? '';
    const payload = err.response?.data;

    // Only these 402 codes mean "the subscription itself is dead" — emitted by
    // requireActivePlan.ts. Everything else (plan_not_supported,
    // cap_reached, etc.) is a feature-gate refusal from an active session
    // and must bubble up so the caller can render its own error UI.
    const INACTIVE_PLAN_CODES = new Set([
      'plan_cancelled',
      'plan_past_due',
      'plan_expired',
      'trial_expired',
    ]);

    if (status === 401) {
      useAuthStore.getState().clear();
      // phase3: an account the firm turned off says so on the sign-in page.
      if (code === 'account_inactive' && typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth')) {
        window.location.assign('/auth?reason=account_inactive');
      }
    } else if (status === 402 && code === 'seat_cap_exceeded') {
      // Seat cap reached on an invite/accept. Surface an upgrade prompt
      // modal; do NOT log the user out. The current session is still valid.
      useUIStore.getState().showCapPrompt({
        kind: 'seat_cap',
        cap: payload?.cap ?? 0,
        used: payload?.used ?? 0,
        planTier: payload?.planTier ?? null,
      });
    } else if (status === 402 && INACTIVE_PLAN_CODES.has(code)) {
      // Plan inactive (cancelled / past due / past renews_at). Forced logout
      // with a reason on the next URL so the login page can show a banner.
      useAuthStore.getState().clear();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth')) {
        window.location.assign(`/auth?reason=${encodeURIComponent(code || 'plan_inactive')}`);
      }
    } else if (status === 402 && code === 'credits_exhausted') {
      // Not enough AI credits for this action. Nothing was charged; the
      // session stays valid.
      const d = payload?.details ?? {};
      useUIStore.getState().showCapPrompt({
        kind: 'credits',
        cap: Number(d.balance ?? 0),
        used: Number(d.needed ?? 0),
        ...(d.resetsAt ? { resetsAt: d.resetsAt } : {}),
        planTier: null,
      });
    } else if (status === 403 && (code === 'mfa_verification_required' || code === 'mfa_setup_required')) {
      // Two-step login for admins (review item 18): ask for the code, or take
      // them to set-up. Only admin routes answer this; the session stays.
      useUIStore.getState().setMfaGate(code === 'mfa_setup_required' ? 'setup' : 'verify');
    } else if (status === 429 && code === 'ai_quota_exceeded') {
      // Monthly AI cap hit. Surface upgrade-or-wait modal.
      useUIStore.getState().showCapPrompt({
        kind: 'ai_quota',
        cap: payload?.cap ?? 0,
        used: payload?.used ?? 0,
        ...(payload?.resetsAt ? { resetsAt: payload.resetsAt } : {}),
        planTier: payload?.planTier ?? null,
      });
    }

    // Unwrap the server's clean `{ error: "..." }` message onto err.message.
    // Without this, every caller reading `(mutation.error as Error).message`
    // (sign-in, sign-up, invite-member, etc.) sees axios's generic
    // "Request failed with status code NNN" instead of the actionable
    // message the API actually sent. err.response/err.response.data/
    // isAxiosError are left untouched for callers that branch on status/code.
    if (payload?.error) {
      err.message = payload.error;
    }
    // A rate limit with no message (the per-IP limiter) must not show
    // axios's raw "Request failed with status code 429".
    else if (status === 429) {
      err.message = 'Too many requests right now. Wait a minute and try again.';
    }
    // Android app: no purchase wording in error messages (Play payments policy).
    const nativeCopy = nativeErrorCopy(code);
    if (nativeCopy) err.message = nativeCopy;
    return Promise.reject(err);
  },
);

// All endpoints are namespaced under /api on the backend.
export const api = {
  get: <T>(path: string, params?: Record<string, unknown>) =>
    apiClient.get<T>(`/api${path}`, { params }).then((r) => r.data),
  post: <T>(path: string, body?: unknown) =>
    apiClient.post<T>(`/api${path}`, body).then((r) => r.data),
  /** GET a binary (blob) response — e.g. an invoice PDF. */
  getBlob: (path: string) =>
    apiClient.get(`/api${path}`, { responseType: 'blob' }).then((r) => r.data as Blob),
  /** POST expecting a binary (blob) response — e.g. a server-rendered PDF. */
  postBlob: (path: string, body?: unknown) =>
    apiClient
      .post(`/api${path}`, body, { responseType: 'blob' })
      .then((r) => r.data as Blob),
  put: <T>(path: string, body?: unknown) =>
    apiClient.put<T>(`/api${path}`, body).then((r) => r.data),
  patch: <T>(path: string, body?: unknown) =>
    apiClient.patch<T>(`/api${path}`, body).then((r) => r.data),
  delete: <T>(path: string) => apiClient.delete<T>(`/api${path}`).then((r) => r.data),
};
