import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  APNS_HOSTS, JWT_REUSE_MS, apnsHeaders, apnsJwt, apnsPayload, isApnsDeviceToken, isDeadApnsToken, parseP8, providerToken,
  type ApnsConfig,
} from '../apns';

// iPhone app push (build-docs/features/mobile-push.md): the APNs sender's
// pure parts. No network: the HTTP/2 call itself is checked on a phone.

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const p8 = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const cfg: ApnsConfig = { keyId: 'ABC123DEFG', teamId: 'K9NZMR7664', key: privateKey, bundleId: 'in.sirahdigital.difai', host: APNS_HOSTS.production };
const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
const TOKEN = 'a'.repeat(64);

describe('APNs provider token (JWT)', () => {
  it('is ES256 with kid = Key ID, iss = Team ID, iat = now, and a valid raw r||s signature', () => {
    const jwt = apnsJwt(cfg.keyId, cfg.teamId, cfg.key, 1_767_000_000);
    const [h, c, s] = jwt.split('.');
    expect(decode(h!)).toEqual({ alg: 'ES256', kid: 'ABC123DEFG' });
    expect(decode(c!)).toEqual({ iss: 'K9NZMR7664', iat: 1_767_000_000 });
    const sig = Buffer.from(s!, 'base64url');
    expect(sig).toHaveLength(64); // JOSE form, not DER
    expect(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, sig)).toBe(true);
  });

  it('is reused for 50 minutes, then signed again (Apple: not older than 60, not refreshed under 20)', () => {
    const t0 = 2_000_000_000_000;
    const first = providerToken(cfg, t0);
    expect(providerToken(cfg, t0 + 30 * 60 * 1000)).toBe(first);
    const later = providerToken(cfg, t0 + JWT_REUSE_MS);
    expect(later).not.toBe(first);
    expect(decode(later.split('.')[1]!)['iat']).toBe(Math.floor((t0 + JWT_REUSE_MS) / 1000));
    expect(JWT_REUSE_MS).toBeGreaterThanOrEqual(20 * 60 * 1000);
    expect(JWT_REUSE_MS).toBeLessThan(60 * 60 * 1000);
  });

  it('reads the .p8 as base64 of the file or as the PEM text; anything else is refused', () => {
    expect(parseP8(Buffer.from(p8).toString('base64'))?.asymmetricKeyType).toBe('ec');
    expect(parseP8(p8)?.asymmetricKeyType).toBe('ec');
    expect(parseP8(p8.replace(/\n/g, '\\n'))?.asymmetricKeyType).toBe('ec');
    expect(parseP8('')).toBeNull();
    expect(parseP8('bm90IGEga2V5')).toBeNull();
    const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    expect(parseP8(rsa)).toBeNull();
  });
});

describe('APNs request', () => {
  it('payload: alert title/body, default sound, and the page url the app opens on tap', () => {
    expect(apnsPayload({ title: 'Hearing tomorrow', body: 'Rao v. State, Court 4', url: '/app/cases' })).toEqual({
      aps: { alert: { title: 'Hearing tomorrow', body: 'Rao v. State, Court 4' }, sound: 'default' },
      url: '/app/cases',
    });
    expect((apnsPayload({ title: 't', body: 'b', url: '/app/x', badge: 3 }).aps as Record<string, unknown>)['badge']).toBe(3);
  });

  it('headers: device path, bearer JWT, topic = bundle id, alert type, priority 10, expiry in a day', () => {
    const h = apnsHeaders(cfg, TOKEN, 'jwt.x.y', { tag: 'hearing:42' }, 1000);
    expect(h).toMatchObject({
      ':method': 'POST',
      ':path': `/3/device/${TOKEN}`,
      authorization: 'bearer jwt.x.y',
      'apns-topic': 'in.sirahdigital.difai',
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(1000 + 86400),
      'apns-collapse-id': 'hearing:42',
    });
    expect(Buffer.byteLength(String(apnsHeaders(cfg, TOKEN, 'j', { tag: 'x'.repeat(200) }, 0)['apns-collapse-id']))).toBe(64);
    expect(apnsHeaders(cfg, TOKEN, 'j', {}, 0)['apns-collapse-id']).toBeUndefined();
  });

  it('only hex device tokens are accepted (never a path)', () => {
    expect(isApnsDeviceToken('0A1b'.repeat(16))).toBe(true);
    expect(isApnsDeviceToken('abc')).toBe(false);
    expect(isApnsDeviceToken(`${'a'.repeat(64)}/../x`)).toBe(false);
    expect(isApnsDeviceToken('fcm-token:APA91b'.padEnd(80, 'x'))).toBe(false);
  });
});

describe('APNs dead tokens', () => {
  it('410 Unregistered, 400 BadDeviceToken and DeviceTokenNotForTopic remove the device', () => {
    expect(isDeadApnsToken(410, '{"reason":"Unregistered","timestamp":1}')).toBe(true);
    expect(isDeadApnsToken(400, '{"reason":"BadDeviceToken"}')).toBe(true);
    expect(isDeadApnsToken(400, '{"reason":"DeviceTokenNotForTopic"}')).toBe(true);
  });

  it('server-side problems keep the device', () => {
    expect(isDeadApnsToken(403, '{"reason":"ExpiredProviderToken"}')).toBe(false);
    expect(isDeadApnsToken(403, '{"reason":"InvalidProviderToken"}')).toBe(false);
    expect(isDeadApnsToken(400, '{"reason":"BadTopic"}')).toBe(false);
    expect(isDeadApnsToken(429, '{"reason":"TooManyRequests"}')).toBe(false);
    expect(isDeadApnsToken(503, 'unavailable')).toBe(false);
  });
});
