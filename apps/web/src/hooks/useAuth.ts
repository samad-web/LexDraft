import { forgetNativePushToken } from './useNativePush';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, SignInRequest, SignUpRequest } from '@lexdraft/types';
import { api } from '@/lib/api';
import { readCameFrom } from '@/lib/came-from';
import { claritySignedUp } from '@/lib/clarity';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { isMfaChallenge, type SignInResult } from '@/lib/auth-types';
import { useOutbox } from '@/lib/court/outbox';
import { useConfirmOrNative } from '@/components/ConfirmDialog';

/**
 * Auth mutations always wipe the React Query cache before swapping the session.
 *
 * Without this, queries keyed by stable strings (e.g. `['dashboard']`) keep
 * returning the previous user's data after sign-in. The dashboard greeting
 * reads from `/dashboard`, so without this clear a fresh sign-in as user B
 * shows "Good morning, A." until the first refetch lands.
 */
export function useSignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  return useMutation<SignInResult, Error, SignInRequest>({
    mutationFn: (body) => api.post<SignInResult>('/auth/sign-in', body),
    onSuccess: (r) => {
      // MFA-challenge branch: the server has accepted the password but is
      // withholding the session token until the user proves possession of
      // their TOTP factor. Do NOT setSession yet - the caller (AuthView)
      // routes to the challenge sub-step using the returned `challengeId`.
      if (isMfaChallenge(r)) return;

      // Fully authenticated branch - swap the session, blow away the cache.
      qc.clear();
      setSession(r.user, r.token);

      // Role mandates MFA but the user has no factor on file. Flip the UI
      // flag so the MfaPromptBanner stays mounted and the user is nudged
      // into enrolment on first action.
      if (r.mustEnrollMfa) {
        setForceMfaEnrollment(true);
      } else {
        // Belt-and-braces: clear any stale flag from a prior session.
        setForceMfaEnrollment(false);
      }
    },
  });
}

/** Superadmin console sign-in (/admin): username + password, no Google. */
export function useAdminSignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  return useMutation<SignInResult, Error, { username: string; password: string }>({
    mutationFn: (body) => api.post<SignInResult>('/auth/admin/sign-in', body),
    onSuccess: (r) => {
      if (isMfaChallenge(r)) return;
      qc.clear();
      setSession(r.user, r.token);
      setForceMfaEnrollment(!!r.mustEnrollMfa);
    },
  });
}

export function useSignUp() {
  const setSession = useAuthStore((s) => s.setSession);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SignUpRequest) => api.post<AuthResponse>('/auth/sign-up', { ...body, cameFrom: readCameFrom() }),
    onSuccess: (r) => {
      claritySignedUp();
      qc.clear();
      setSession(r.user, r.token);
    },
  });
}

// ---- Google sign-in + WhatsApp-verified sign-up ----------------------------

export interface GoogleSignupRequired {
  signupRequired: true;
  /** Short-lived token for the sign-up steps below; not a session. */
  signupToken: string;
  profile: { email: string; name: string; picture?: string };
}
export type GoogleSignInResult = SignInResult | GoogleSignupRequired;

export function isGoogleSignupRequired(r: GoogleSignInResult): r is GoogleSignupRequired {
  return (r as GoogleSignupRequired).signupRequired === true;
}

/** Existing account: same handling as useSignIn (session or MFA challenge).
 *  New Google account: no session; the caller runs the WhatsApp step. */
export function useGoogleSignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  return useMutation<GoogleSignInResult, Error, { credential: string; intent?: 'signin' | 'signup' }>({
    mutationFn: (body) => api.post<GoogleSignInResult>('/auth/google', body),
    onSuccess: (r) => {
      if (isGoogleSignupRequired(r) || isMfaChallenge(r)) return;
      qc.clear();
      setSession(r.user, r.token);
      setForceMfaEnrollment(!!r.mustEnrollMfa);
    },
  });
}

/** Sign in with Apple (iPhone app). Existing accounts only: the API answers
 *  404 apple_account_not_found / 409 apple_link_required otherwise. */
export function useAppleSignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  return useMutation<SignInResult, Error, { identityToken: string; nonce?: string; authorizationCode?: string }>({
    mutationFn: (body) => api.post<SignInResult>('/auth/apple', body),
    onSuccess: (r) => {
      if (isMfaChallenge(r)) return;
      qc.clear();
      setSession(r.user, r.token);
      setForceMfaEnrollment(!!r.mustEnrollMfa);
    },
  });
}

/** Seconds until a JWT's `exp` (0 if unreadable). Reads only; no verification. */
export function jwtSecondsLeft(token: string, now = Date.now()): number {
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
    const exp = Number((JSON.parse(json) as { exp?: unknown }).exp);
    return Number.isFinite(exp) ? Math.max(0, exp - Math.floor(now / 1000)) : 0;
  } catch {
    return 0;
  }
}

/** Link an Apple ID / Google account to the account just signed in to
 *  (the app keeps the provider token from a refused social sign-in and links
 *  it after the password sign-in). Never throws: a failed link is silent. */
export async function linkSocialAfterSignIn(
  link: { provider: 'apple'; identityToken: string; nonce?: string; authorizationCode?: string } | { provider: 'google'; credential: string },
): Promise<boolean> {
  // An expired Google token gets 401 from /auth/google/connect, and any 401
  // signs the user out (lib/api.ts): skip tokens that are about to expire.
  if (jwtSecondsLeft(link.provider === 'apple' ? link.identityToken : link.credential) < 60) return false;
  try {
    if (link.provider === 'apple') {
      await api.post('/auth/apple/connect', {
        identityToken: link.identityToken,
        ...(link.nonce ? { nonce: link.nonce } : {}),
        ...(link.authorizationCode ? { authorizationCode: link.authorizationCode } : {}),
      });
    } else {
      await api.post('/auth/google/connect', { credential: link.credential });
    }
    return true;
  } catch {
    return false;
  }
}

/** Google check for the sign-up page: same call as useGoogleSignIn but it
 *  does NOT start a session, so an existing account can be shown to the
 *  user first ("you already have an account") instead of jumping in. */
export function useGoogleSignupCheck() {
  return useMutation<GoogleSignInResult, Error, { credential: string }>({
    mutationFn: (body) => api.post<GoogleSignInResult>('/auth/google', body),
  });
}

/** Starts the session for a sign-in result obtained by useGoogleSignupCheck. */
export function useApplySignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  return (r: SignInResult) => {
    if (isMfaChallenge(r)) return;
    qc.clear();
    setSession(r.user, r.token);
    setForceMfaEnrollment(!!r.mustEnrollMfa);
  };
}

// ---- Sign-up form: name, email, WhatsApp number, password -----------------

export function useSendSignupOtp() {
  return useMutation({
    mutationFn: (body: { signupToken: string; phone: string }) =>
      api.post<{ challengeId: string; expiresAt: string; resendAfterSeconds: number; phone: string; emailedTo?: string | null; whatsappSent?: boolean }>(
        '/auth/signup/otp/send', body,
      ),
  });
}

export function useVerifySignupOtp() {
  return useMutation({
    mutationFn: (body: { signupToken: string; challengeId: string; code: string }) =>
      api.post<{ signupToken: string; phone: string }>('/auth/signup/otp/verify', body),
  });
}

// ---- Forgot password: code on the account's WhatsApp ------------------------

export function useForgotPassword() {
  return useMutation({
    mutationFn: (body: { email: string }) =>
      api.post<{ challengeId: string; resendAfterSeconds: number }>('/auth/password/forgot', body),
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (body: { challengeId: string; code: string; password: string }) =>
      api.post<{ ok: true }>('/auth/password/reset', body),
  });
}

export interface GoogleSignUpRequest extends Omit<SignUpRequest, 'email' | 'name' | 'password'> {
  /** Must be the token returned by useVerifySignupOtp. */
  signupToken: string;
  name?: string;
  /** Google accounts need no password (Forgot password sets one later). */
  password?: string;
}

export function useGoogleSignUp() {
  const setSession = useAuthStore((s) => s.setSession);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GoogleSignUpRequest) => api.post<AuthResponse>('/auth/google/sign-up', { ...body, cameFrom: readCameFrom() }),
    onSuccess: (r) => {
      claritySignedUp();
      qc.clear();
      setSession(r.user, r.token);
    },
  });
}

export type FirmEnquirySize = '9-25' | '26-50' | '51-100' | '100+';

export interface FirmEnquiryRequest {
  name: string;
  email: string;
  phone?: string;
  firmName: string;
  firmSize: FirmEnquirySize;
  primaryCourt?: string;
  practiceAreas?: string;
  message?: string;
}

/**
 * Firm-tier sign-up bypasses self-serve account creation. The user fills a
 * contact form and a partner reaches out. The endpoint is public and rate-
 * limited by the same signUpLimiter that protects /auth/sign-up.
 */
export function useFirmEnquiry() {
  return useMutation({
    mutationFn: (body: FirmEnquiryRequest) =>
      api.post<{ ok: true; id: string }>('/auth/firm-enquiry', body),
  });
}

export type DemoType = 'contact' | 'schedule';
export interface DemoRequestBody {
  name: string;
  email: string;
  firmName?: string;
  phone?: string;
  preferredTime?: string;
  message?: string;
  demoType: DemoType;
}

/** Public demo-request capture from the landing funnel. Shares the
 *  signUpLimiter on the server so the same IP cannot flood the table. */
export function useDemoRequest() {
  return useMutation({
    mutationFn: (body: DemoRequestBody) =>
      api.post<{ ok: true; id: string }>('/auth/demo-request', body),
  });
}

/** court-mode-outbox: the warning before sign-out deletes unsent offline work. */
export function unsentWarning(n: number) {
  if (n <= 0) return null;
  const one = n === 1;
  return {
    title: 'Changes not sent yet',
    message: `${n} change${one ? '' : 's'} written offline ${one ? 'has' : 'have'} not reached DifAi yet. Signing out deletes ${one ? 'it' : 'them'} from this phone. Connect to the internet first to send ${one ? 'it' : 'them'}.`,
    confirmLabel: 'Sign out anyway',
    cancelLabel: 'Stay signed in',
    danger: true,
  };
}

export function useSignOut() {
  const clear = useAuthStore((s) => s.clear);
  const setForceMfaEnrollment = useUIStore((s) => s.setForceMfaEnrollment);
  const qc = useQueryClient();
  const confirm = useConfirmOrNative();
  return async () => {
    // court-mode-outbox: sign-out deletes everything saved on the phone, unsent
    // notes and photos included, so say so first.
    const { pending, failed } = useOutbox.getState();
    const warning = unsentWarning(pending + failed);
    if (warning && !(await confirm(warning))) return;
    // Unregister this phone's push token while the session still works.
    await forgetNativePushToken();
    void api.post('/auth/sign-out').catch(() => undefined);
    qc.clear();
    clear();
    // The mfa-must-enrol nag is a property of the session, not the device.
    setForceMfaEnrollment(false);
  };
}

// Sign-up form (restored 2026-11-17, owner): name, email, WhatsApp, password.
export interface EmailSignupChallenge {
  signupToken: string;
  challengeId: string;
  expiresAt: string;
  resendAfterSeconds: number;
  phone: string;
  /** Masked email a second code went to (owner 2026-12-26). */
  emailedTo?: string | null;
  whatsappSent?: boolean;
}

/** Checks the email and number are free and sends the WhatsApp code. */
export function useEmailSignupStart() {
  return useMutation({
    mutationFn: (body: { name: string; email: string; phone: string }) =>
      api.post<EmailSignupChallenge>('/auth/signup/email/start', body),
  });
}

/** Code + password -> the account is created and the session starts. */
export function useEmailSignupComplete() {
  const setSession = useAuthStore((s) => s.setSession);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { signupToken: string; challengeId: string; code: string; password: string; acceptTerms: true }) =>
      api.post<AuthResponse>('/auth/signup/email/complete', { ...body, cameFrom: readCameFrom() }),
    onSuccess: (r) => {
      claritySignedUp();
      qc.clear();
      setSession(r.user, r.token);
    },
  });
}
