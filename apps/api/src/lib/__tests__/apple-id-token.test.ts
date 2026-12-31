// Sign in with Apple: identity-token checks (signature, iss, aud, exp, nonce,
// email flags). A locally generated RSA key stands in for Apple's.
import { generateKeyPairSync } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../env';
import {
  APPLE_ISSUER, isAppleRelayEmail, resetAppleKeyCache, sha256Hex, verifyAppleClaims, verifyAppleIdToken,
} from '../apple-id-token';

const BUNDLE = 'in.sirahdigital.difai';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'apple-k1', alg: 'RS256', use: 'sig' };

const RAW_NONCE = 'raw-nonce-0123456789abcdef';
const sign = (
  claims: Record<string, unknown>,
  o: { aud?: string; iss?: string; expiresIn?: number; key?: typeof privateKey; kid?: string } = {},
) => jwt.sign(claims, o.key ?? privateKey, {
  algorithm: 'RS256', keyid: o.kid ?? 'apple-k1', issuer: o.iss ?? APPLE_ISSUER, audience: o.aud ?? BUNDLE,
  expiresIn: o.expiresIn ?? 300,
});
const base = { sub: '001234.abcdef.1234', email: 'Asha@Example.com', email_verified: 'true', nonce: sha256Hex(RAW_NONCE) };

describe('verifyAppleClaims', () => {
  const opts = { audiences: [BUNDLE], rawNonce: RAW_NONCE };

  it('accepts a valid token: sub, lower-cased email, verified (string "true")', () => {
    expect(verifyAppleClaims(sign(base), publicKey, opts)).toEqual({
      sub: base.sub, email: 'asha@example.com', emailVerified: true, isPrivateEmail: false,
    });
  });

  it('accepts JSON booleans too', () => {
    const id = verifyAppleClaims(sign({ ...base, email_verified: true }), publicKey, opts);
    expect(id.emailVerified).toBe(true);
  });

  it('flags a Hide My Email relay address (claim or domain)', () => {
    const relay = { ...base, email: 'x7y8@privaterelay.appleid.com' };
    expect(verifyAppleClaims(sign({ ...relay, is_private_email: 'true' }), publicKey, opts).isPrivateEmail).toBe(true);
    expect(verifyAppleClaims(sign(relay), publicKey, opts).isPrivateEmail).toBe(true);
    expect(isAppleRelayEmail('a@privaterelay.appleid.com')).toBe(true);
    expect(isAppleRelayEmail('a@gmail.com')).toBe(false);
  });

  it('no email shared: email null, not verified', () => {
    const { email: _e, email_verified: _v, ...noEmail } = base;
    expect(verifyAppleClaims(sign(noEmail), publicKey, opts)).toEqual({
      sub: base.sub, email: null, emailVerified: false, isPrivateEmail: false,
    });
  });

  it('email_verified false stays false', () => {
    expect(verifyAppleClaims(sign({ ...base, email_verified: 'false' }), publicKey, opts).emailVerified).toBe(false);
  });

  it('rejects another audience (e.g. a different app)', () => {
    expect(() => verifyAppleClaims(sign(base, { aud: 'com.other.app' }), publicKey, opts)).toThrow(/invalid/);
  });

  it('rejects another issuer', () => {
    expect(() => verifyAppleClaims(sign(base, { iss: 'https://evil.example.com' }), publicKey, opts)).toThrow(/invalid/);
  });

  it('rejects an expired token', () => {
    expect(() => verifyAppleClaims(sign(base, { expiresIn: -10 }), publicKey, opts)).toThrow(/expired/);
  });

  it('rejects a token signed by another key', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(() => verifyAppleClaims(sign(base, { key: other }), publicKey, opts)).toThrow();
  });

  it('rejects alg none / HS256 tokens', () => {
    const none = jwt.sign(base, '', { algorithm: 'none', issuer: APPLE_ISSUER, audience: BUNDLE });
    expect(() => verifyAppleClaims(none, publicKey, opts)).toThrow();
  });

  it('nonce: wrong raw nonce, missing raw nonce, or raw (unhashed) nonce in the token are refused', () => {
    expect(() => verifyAppleClaims(sign(base), publicKey, { ...opts, rawNonce: 'another-nonce-0123456789' })).toThrow();
    expect(() => verifyAppleClaims(sign(base), publicKey, { audiences: [BUNDLE], rawNonce: null })).toThrow();
    expect(() => verifyAppleClaims(sign({ ...base, nonce: RAW_NONCE }), publicKey, opts)).toThrow();
  });

  it('nonce: a raw nonce sent for a token without one is refused', () => {
    const { nonce: _n, ...noNonce } = base;
    expect(() => verifyAppleClaims(sign(noNonce), publicKey, opts)).toThrow();
  });

  it('nonce is required: a token without one, sent without one, is refused (replayable)', () => {
    const { nonce: _n, ...noNonce } = base;
    expect(() => verifyAppleClaims(sign(noNonce), publicKey, { audiences: [BUNDLE], rawNonce: undefined })).toThrow(/invalid/);
    expect(() => verifyAppleClaims(sign(noNonce), publicKey, { audiences: [BUNDLE], rawNonce: '' })).toThrow(/invalid/);
  });

  it('rejects a token without sub', () => {
    const { sub: _s, ...noSub } = base;
    expect(() => verifyAppleClaims(sign(noSub), publicKey, opts)).toThrow();
  });

  it('no audience configured: 503', () => {
    expect(() => verifyAppleClaims(sign(base), publicKey, { audiences: [], rawNonce: RAW_NONCE })).toThrow(/not configured/);
  });
});

describe('verifyAppleIdToken (JWKS fetch)', () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ keys: [jwk] })));
  beforeAll(() => { vi.stubGlobal('fetch', fetchMock); });
  beforeEach(() => { resetAppleKeyCache(); fetchMock.mockClear(); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('default audience is the iPhone bundle id', () => {
    expect(env.appleClientIds).toContain(BUNDLE);
  });

  it('verifies against Apple keys and caches them', async () => {
    const id = await verifyAppleIdToken(sign(base), RAW_NONCE);
    expect(id.sub).toBe(base.sub);
    await verifyAppleIdToken(sign(base), RAW_NONCE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://appleid.apple.com/auth/keys');
  });

  it('unknown kid: refetches once, then refuses', async () => {
    await expect(verifyAppleIdToken(sign(base, { kid: 'nope' }), RAW_NONCE)).rejects.toThrow(/invalid/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('garbage token is refused without a fetch', async () => {
    await expect(verifyAppleIdToken('not-a-jwt-at-all-xxxxxxxx', RAW_NONCE)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
