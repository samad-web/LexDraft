/**
 * "Sign in with Apple" in the iPhone app (binary build 4+, lib/native-caps.ts),
 * through @capgo/capacitor-social-login's apple provider (AuthenticationServices,
 * the system sheet with Face ID). The API verifies the identity token at
 * POST /auth/apple (apps/api/src/lib/apple-id-token.ts).
 *
 * Nonce (required by the API, against replay): a random raw nonce stays here;
 * Apple gets its SHA-256 (hex) and puts that in the token; the API gets the
 * raw value and compares hashes. Without crypto.subtle (the app's WebView has
 * it; Court Mode needs it too) the sheet is not opened at all.
 */
import type { SocialLogin as SocialLoginPlugin } from '@capgo/capacitor-social-login';
import { isIOSApp } from './google';
import { iosBinarySupportsSocialLoginSync } from './native-caps';

/** Apple offered on this device: iPhone app with a new-enough binary. */
export const appleSignInAvailable = (): boolean => isIOSApp() && iosBinarySupportsSocialLoginSync();

export interface AppleCredential {
  identityToken: string;
  /** Raw nonce (send to the API with the token). */
  nonce: string;
  /** One-time authorization code (5 min): the API swaps it for the Apple
   *  refresh token it revokes when the account is deleted (App Store 5.1.1(v)). */
  authorizationCode?: string;
}

function randomNonce(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(s: string): Promise<string | null> {
  try {
    if (!globalThis.crypto?.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

let ready: Promise<typeof SocialLoginPlugin> | null = null;

/** Open the Sign in with Apple sheet; resolves with the identity token. */
export async function appleCredential(): Promise<AppleCredential> {
  if (!appleSignInAvailable()) throw new Error('Sign in with Apple is not available in this version of the app.');
  if (!ready) {
    ready = import('@capgo/capacitor-social-login').then(async ({ SocialLogin }) => {
      // iOS ignores clientId (the bundle id is the audience); an empty
      // redirectUrl keeps the plugin from posting to a backend itself.
      await SocialLogin.initialize({ apple: { clientId: 'in.sirahdigital.difai', redirectUrl: '' } });
      return SocialLogin;
    });
    ready.catch(() => { ready = null; });
  }
  const raw = randomNonce();
  const hashed = await sha256Hex(raw);
  if (!hashed) throw new Error('Sign in with Apple is not available on this phone. Sign in with your email and password.');
  const SocialLogin = await ready;
  const res = await SocialLogin.login({
    provider: 'apple',
    // Email only matters for matching an existing DifAi account; no name needed.
    options: { scopes: ['email'], nonce: hashed },
  });
  // Legacy mode (useProperTokenExchange off, no redirectUrl): the plugin puts
  // the authorization code in accessToken.token.
  const result = res.result as { idToken?: string | null; authorizationCode?: string | null; accessToken?: { token?: string | null } | null };
  if (!result.idToken) throw new Error('Apple sign-in did not return an identity token.');
  const code = result.authorizationCode || result.accessToken?.token || '';
  return { identityToken: result.idToken, nonce: raw, ...(code ? { authorizationCode: code } : {}) };
}

/** The user closed the Apple / Google sheet: not an error worth showing. */
export function isCancelError(err: unknown): boolean {
  const e = err as { message?: string; code?: string | number } | null;
  const msg = `${e?.message ?? ''} ${e?.code ?? ''}`;
  // The plugin rejects with code USER_CANCELLED (ASAuthorizationError 1001,
  // GIDSignIn -5); older paths only say "canceled" in the message.
  return /cancel/i.test(msg);
}
