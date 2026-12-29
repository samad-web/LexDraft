import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../env';
import {
  APPLE_REVOKE_URL, APPLE_TOKEN_URL, exchangeAppleCode, resetSiwaForTests, revokeAppleToken, siwaClientSecret,
  siwaConfig, siwaEnabled,
} from '../apple-siwa';

// Sign in with Apple token exchange + revocation (App Store 5.1.1(v)).
// No network: Apple's endpoints are a fake fetch.

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const p8b64 = Buffer.from(privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()).toString('base64');
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
const idToken = (sub: string) => `${Buffer.from('{"alg":"RS256"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.sig`;

type Call = { url: string; body: URLSearchParams; headers: Record<string, string> };
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const impl = vi.fn(async (url: string, init: { headers: Record<string, string>; body: string }) => {
    calls.push({ url, body: new URLSearchParams(init.body), headers: init.headers });
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
  });
  return { impl, calls };
}

const saved = { id: env.APPLE_SIWA_KEY_ID, p8: env.APPLE_SIWA_KEY_P8 };
function configure(id: string, p8: string) {
  env.APPLE_SIWA_KEY_ID = id;
  env.APPLE_SIWA_KEY_P8 = p8;
  resetSiwaForTests();
}
afterEach(() => configure(saved.id, saved.p8));

describe('not configured (no Sign in with Apple key)', () => {
  beforeEach(() => configure('', ''));

  it('is off, and exchange / revoke are quiet no-ops that never call Apple', async () => {
    expect(siwaEnabled()).toBe(false);
    const f = fakeFetch(200, {});
    expect(await exchangeAppleCode('code', 'sub', { fetchImpl: f.impl })).toBeNull();
    expect(await revokeAppleToken('tok', { fetchImpl: f.impl })).toBe('not_configured');
    expect(f.impl).not.toHaveBeenCalled();
  });

  it('a key id without a usable .p8 stays off', () => {
    configure('KEYID12345', 'bm90IGEga2V5');
    expect(siwaEnabled()).toBe(false);
  });
});

describe('configured', () => {
  beforeEach(() => configure('KEYID12345', p8b64));

  it('client_secret: ES256, kid, iss = team, aud = appleid, sub = bundle id, short expiry, valid signature', () => {
    const cfg = siwaConfig()!;
    expect(cfg.clientId).toBe('in.sirahdigital.difai');
    expect(cfg.teamId).toBe(env.APNS_TEAM_ID || 'K9NZMR7664');
    const jwt = siwaClientSecret(cfg, 1_767_000_000);
    const [h, c, s] = jwt.split('.');
    expect(decode(h!)).toEqual({ alg: 'ES256', kid: 'KEYID12345' });
    expect(decode(c!)).toEqual({
      iss: cfg.teamId, iat: 1_767_000_000, exp: 1_767_000_300, aud: 'https://appleid.apple.com', sub: 'in.sirahdigital.difai',
    });
    const sig = Buffer.from(s!, 'base64url');
    expect(sig).toHaveLength(64);
    expect(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, sig)).toBe(true);
  });

  it('exchange: posts the code form to /auth/token and returns the refresh token for the same Apple user', async () => {
    const f = fakeFetch(200, { refresh_token: 'r.abc', id_token: idToken('apple-sub-1') });
    expect(await exchangeAppleCode('c.one', 'apple-sub-1', { fetchImpl: f.impl })).toBe('r.abc');
    const call = f.calls[0]!;
    expect(call.url).toBe(APPLE_TOKEN_URL);
    expect(call.headers['content-type']).toBe('application/x-www-form-urlencoded');
    expect(call.body.get('grant_type')).toBe('authorization_code');
    expect(call.body.get('code')).toBe('c.one');
    expect(call.body.get('client_id')).toBe('in.sirahdigital.difai');
    expect(call.body.get('client_secret')?.split('.')).toHaveLength(3);
  });

  it('exchange: a code that belongs to another Apple user, a refusal or no refresh token keeps nothing', async () => {
    expect(await exchangeAppleCode('c', 'apple-sub-1', { fetchImpl: fakeFetch(200, { refresh_token: 'r', id_token: idToken('someone-else') }).impl })).toBeNull();
    expect(await exchangeAppleCode('c', 'apple-sub-1', { fetchImpl: fakeFetch(400, { error: 'invalid_grant' }).impl })).toBeNull();
    expect(await exchangeAppleCode('c', 'apple-sub-1', { fetchImpl: fakeFetch(200, { id_token: idToken('apple-sub-1') }).impl })).toBeNull();
    expect(await exchangeAppleCode('', 'apple-sub-1', { fetchImpl: fakeFetch(200, {}).impl })).toBeNull();
    const boom = vi.fn(async () => { throw new Error('network'); });
    expect(await exchangeAppleCode('c', 'apple-sub-1', { fetchImpl: boom })).toBeNull();
  });

  it('revoke: posts token + refresh_token hint to /auth/revoke; 200 = revoked', async () => {
    const f = fakeFetch(200, '');
    expect(await revokeAppleToken('r.abc', { fetchImpl: f.impl })).toBe('revoked');
    const call = f.calls[0]!;
    expect(call.url).toBe(APPLE_REVOKE_URL);
    expect(call.body.get('token')).toBe('r.abc');
    expect(call.body.get('token_type_hint')).toBe('refresh_token');
    expect(call.body.get('client_id')).toBe('in.sirahdigital.difai');
    expect(call.body.get('client_secret')?.split('.')).toHaveLength(3);
  });

  it('revoke: invalid_grant = already dead; other errors and network failures = failed (never throws)', async () => {
    expect(await revokeAppleToken('r', { fetchImpl: fakeFetch(400, { error: 'invalid_grant' }).impl })).toBe('already_invalid');
    expect(await revokeAppleToken('r', { fetchImpl: fakeFetch(400, { error: 'invalid_client' }).impl })).toBe('failed');
    expect(await revokeAppleToken('r', { fetchImpl: fakeFetch(503, 'down').impl })).toBe('failed');
    const boom = vi.fn(async () => { throw new Error('network'); });
    expect(await revokeAppleToken('r', { fetchImpl: boom })).toBe('failed');
  });
});
