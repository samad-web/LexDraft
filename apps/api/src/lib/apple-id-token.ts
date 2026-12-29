/**
 * Verifies a "Sign in with Apple" identity token (the JWT the iPhone app gets
 * from AuthenticationServices) the same way google-id-token.ts verifies
 * Google's: fetch Apple's JWKS, turn the matching JWK into a KeyObject with
 * node:crypto, and let jsonwebtoken check signature, issuer, audience and
 * expiry. No extra dependency.
 *
 * Nonce (required): the app makes a random raw nonce, hands SHA-256(raw) (hex)
 * to Apple and sends the raw value to the API with the token. Apple copies the
 * hashed value into the token's `nonce` claim, so a token lifted from a log
 * cannot be replayed without the raw value. A token without a nonce is
 * refused: it could be replayed by anyone holding it until it expires.
 *
 * https://developer.apple.com/documentation/signinwithapple/verifying-a-user
 */
import { createHash, createPublicKey, timingSafeEqual, type JsonWebKey, type KeyObject } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../env';
import { HttpError, UnauthorizedError } from './errors';

const JWKS_URL = 'https://appleid.apple.com/auth/keys';
export const APPLE_ISSUER = 'https://appleid.apple.com';

type Jwk = JsonWebKey & { kid: string };

let keyCache: { keys: Map<string, KeyObject>; expiresAt: number } | null = null;

async function loadKeys(force = false): Promise<Map<string, KeyObject>> {
  if (!force && keyCache && keyCache.expiresAt > Date.now()) return keyCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new HttpError(503, 'Could not reach Apple to verify sign-in. Try again.');
  const body = (await res.json()) as { keys: Jwk[] };
  const keys = new Map<string, KeyObject>();
  for (const k of body.keys) keys.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
  // Apple does not send a useful max-age; keys rotate rarely. Refetch hourly
  // and on an unknown kid.
  keyCache = { keys, expiresAt: Date.now() + 3600 * 1000 };
  return keys;
}

/** Test hook: forget cached Apple keys. */
export function resetAppleKeyCache(): void {
  keyCache = null;
}

export interface AppleIdentity {
  /** Apple's stable user id for this app team. */
  sub: string;
  /** Lower-cased, or null when the user shared no email. */
  email: string | null;
  /** Apple attests the user controls `email` (true for relay addresses too). */
  emailVerified: boolean;
  /** "Hide My Email" relay address (…@privaterelay.appleid.com). */
  isPrivateEmail: boolean;
}

/** Apple sends booleans either as JSON booleans or as "true"/"false". */
const truthy = (v: unknown): boolean => v === true || v === 'true';

export const isAppleRelayEmail = (email: string | null | undefined): boolean =>
  !!email && /@privaterelay\.appleid\.com$/i.test(email);

export const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

function sameString(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Claims checks on a token whose signing key is already known. Exported for
 * unit tests (a locally generated key stands in for Apple's).
 */
export function verifyAppleClaims(
  idToken: string,
  key: KeyObject,
  opts: { audiences: string[]; rawNonce: string | null | undefined; now?: number },
): AppleIdentity {
  if (opts.audiences.length === 0) {
    throw new HttpError(503, 'Sign in with Apple is not configured on this server.');
  }
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(idToken, key, {
      algorithms: ['RS256'],
      issuer: APPLE_ISSUER,
      audience: opts.audiences as [string, ...string[]],
      ...(opts.now !== undefined ? { clockTimestamp: Math.floor(opts.now / 1000) } : {}),
    }) as jwt.JwtPayload;
  } catch {
    throw new UnauthorizedError('Apple sign-in expired or was invalid. Try again.');
  }
  if (typeof claims.sub !== 'string' || !claims.sub) {
    throw new UnauthorizedError('Apple sign-in expired or was invalid. Try again.');
  }
  // Nonce: always required, and the token's must be SHA-256 of the raw one.
  const tokenNonce = typeof claims.nonce === 'string' ? claims.nonce : null;
  if (!opts.rawNonce || !tokenNonce || !sameString(tokenNonce, sha256Hex(opts.rawNonce))) {
    throw new UnauthorizedError('Apple sign-in expired or was invalid. Try again.');
  }
  const email = typeof claims.email === 'string' && claims.email.includes('@') ? claims.email.trim().toLowerCase() : null;
  return {
    sub: claims.sub,
    email,
    emailVerified: !!email && truthy(claims.email_verified),
    isPrivateEmail: !!email && (truthy(claims.is_private_email) || isAppleRelayEmail(email)),
  };
}

export async function verifyAppleIdToken(idToken: string, rawNonce: string): Promise<AppleIdentity> {
  if (env.appleClientIds.length === 0) {
    throw new HttpError(503, 'Sign in with Apple is not configured on this server.');
  }
  const decoded = jwt.decode(idToken, { complete: true });
  const kid = decoded && typeof decoded === 'object' ? decoded.header.kid : undefined;
  if (!kid) throw new UnauthorizedError('Apple sign-in expired or was invalid. Try again.');

  let key = (await loadKeys()).get(kid);
  if (!key) key = (await loadKeys(true)).get(kid);
  if (!key) throw new UnauthorizedError('Apple sign-in expired or was invalid. Try again.');

  return verifyAppleClaims(idToken, key, { audiences: env.appleClientIds, rawNonce });
}
