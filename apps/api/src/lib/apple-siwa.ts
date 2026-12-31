import crypto from 'node:crypto';
import { env } from '../env';
import { logger } from '../logger';
import { parseP8 } from './apns';

// =============================================================================
// Sign in with Apple: token exchange and revocation (App Store 5.1.1(v)).
//
// Apple requires an app that offers Sign in with Apple to revoke the user's
// Apple tokens when the user deletes their account (REST /auth/revoke). To
// have something to revoke, the server keeps the Apple REFRESH token: at
// sign-in the iPhone app sends the one-time authorization code (valid 5 min)
// with the identity token, and the server swaps it at /auth/token.
//
// Both calls are authenticated with a client_secret: an ES256 JWT signed with
// a "Sign in with Apple" key (developer.apple.com > Keys):
//   header {alg: ES256, kid: Key ID}
//   claims {iss: Team ID, iat, exp (<= 6 months), aud: https://appleid.apple.com,
//           sub: client id = the app's bundle id}
//
// Env (optional; without a key everything here is a quiet no-op):
//   APPLE_SIWA_KEY_ID   10-char Key ID
//   APPLE_SIWA_KEY_P8   base64 of AuthKey_<id>.p8 (or the PEM text)
//   APNS_TEAM_ID        Team ID (same team; default K9NZMR7664)
//   APPLE_CLIENT_IDS    first entry = client id (default in.sirahdigital.difai)
//
// https://developer.apple.com/documentation/sign_in_with_apple/revoke_tokens
// https://developer.apple.com/documentation/sign_in_with_apple/generate_and_validate_tokens
// =============================================================================

export const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
export const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const APPLE_AUDIENCE = 'https://appleid.apple.com';
const TIMEOUT_MS = 5_000;

export interface SiwaConfig {
  keyId: string;
  teamId: string;
  clientId: string;
  key: crypto.KeyObject;
}

let config: SiwaConfig | null | undefined;
export function siwaConfig(): SiwaConfig | null {
  if (config !== undefined) return config;
  config = null;
  const keyId = env.APPLE_SIWA_KEY_ID.trim();
  const raw = env.APPLE_SIWA_KEY_P8.trim();
  if (!keyId || !raw) return config;
  const key = parseP8(raw);
  if (!key) {
    logger.warn('APPLE_SIWA_KEY_P8 is not a base64 .p8 (EC P-256) key: Apple token revocation is off');
    return config;
  }
  config = {
    keyId,
    teamId: env.APNS_TEAM_ID.trim() || 'K9NZMR7664',
    clientId: env.appleClientIds[0] || 'in.sirahdigital.difai',
    key,
  };
  return config;
}

export const siwaEnabled = (): boolean => !!siwaConfig();

/** Test hook: forget the parsed config. */
export function resetSiwaForTests(): void {
  config = undefined;
}

/** client_secret JWT (raw r||s signature, JOSE form). Valid 5 minutes: it is
 *  made fresh for each call, so it never needs to live long. */
export function siwaClientSecret(cfg: SiwaConfig, nowSec: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = `${enc({ alg: 'ES256', kid: cfg.keyId })}.${enc({
    iss: cfg.teamId,
    iat: nowSec,
    exp: nowSec + 300,
    aud: APPLE_AUDIENCE,
    sub: cfg.clientId,
  })}`;
  const sig = crypto.sign('sha256', Buffer.from(input), { key: cfg.key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${sig.toString('base64url')}`;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }>;

const defaultFetch: FetchLike = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

function form(fields: Record<string, string>): string {
  return new URLSearchParams(fields).toString();
}

/** `sub` of an id_token Apple just returned to us over TLS (not re-verified:
 *  it came straight from Apple's token endpoint in answer to our own call). */
function idTokenSub(idToken: unknown): string | null {
  if (typeof idToken !== 'string') return null;
  try {
    const claims = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8')) as { sub?: unknown };
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null;
  }
}

/**
 * Swap the app's one-time authorization code for Apple's refresh token.
 * Returns null (never throws) when not configured, on any Apple error, or when
 * the code belongs to a different Apple user than `expectedSub`.
 */
export async function exchangeAppleCode(
  authorizationCode: string,
  expectedSub: string,
  opts: { fetchImpl?: FetchLike; nowSec?: number } = {},
): Promise<string | null> {
  const cfg = siwaConfig();
  if (!cfg || !authorizationCode) return null;
  try {
    const res = await (opts.fetchImpl ?? defaultFetch)(APPLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({
        client_id: cfg.clientId,
        client_secret: siwaClientSecret(cfg, opts.nowSec ?? Math.floor(Date.now() / 1000)),
        code: authorizationCode,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, body: (await res.text().catch(() => '')).slice(0, 200) }, 'apple-siwa: code exchange refused');
      return null;
    }
    const body = (await res.json()) as { refresh_token?: unknown; id_token?: unknown };
    if (typeof body.refresh_token !== 'string' || !body.refresh_token) return null;
    if (idTokenSub(body.id_token) !== expectedSub) {
      logger.warn('apple-siwa: code exchange returned a different Apple user; not kept');
      return null;
    }
    return body.refresh_token;
  } catch (err) {
    logger.warn({ err }, 'apple-siwa: code exchange failed');
    return null;
  }
}

export type RevokeOutcome = 'revoked' | 'already_invalid' | 'not_configured' | 'failed';

/**
 * Revoke an Apple refresh (or access) token. 200 = revoked. 400 invalid_grant
 * = the token is already dead (user removed the app from their Apple ID, or
 * it was revoked before): nothing left to revoke. Never throws.
 */
export async function revokeAppleToken(
  token: string,
  opts: { hint?: 'refresh_token' | 'access_token'; fetchImpl?: FetchLike; nowSec?: number } = {},
): Promise<RevokeOutcome> {
  const cfg = siwaConfig();
  if (!cfg) return 'not_configured';
  try {
    const res = await (opts.fetchImpl ?? defaultFetch)(APPLE_REVOKE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form({
        client_id: cfg.clientId,
        client_secret: siwaClientSecret(cfg, opts.nowSec ?? Math.floor(Date.now() / 1000)),
        token,
        token_type_hint: opts.hint ?? 'refresh_token',
      }),
    });
    if (res.ok) return 'revoked';
    const text = await res.text().catch(() => '');
    if (res.status === 400 && /invalid_grant/.test(text)) return 'already_invalid';
    logger.warn({ status: res.status, body: text.slice(0, 200) }, 'apple-siwa: revoke refused');
    return 'failed';
  } catch (err) {
    logger.warn({ err }, 'apple-siwa: revoke failed');
    return 'failed';
  }
}
