import crypto from 'node:crypto';
import http2 from 'node:http2';
import { env } from '../env';
import { logger } from '../logger';

// =============================================================================
// Apple Push Notification service for the iPhone app (build-docs/features/
// mobile-push.md). The app's @capacitor/push-notifications hands back the raw
// APNs device token, so the server talks to Apple directly: HTTP/2 to
// api.push.apple.com with token-based auth (an ES256 JWT signed with the
// team's APNs Auth Key, .p8). Node's built-in http2 + crypto only; no SDK.
//
// Env (all optional; without a key, sending is a quiet no-op like FCM):
//   APNS_KEY_ID     10-char Key ID of the APNs Auth Key
//   APNS_TEAM_ID    Apple Team ID (default K9NZMR7664)
//   APNS_KEY_P8     base64 of the AuthKey_<id>.p8 file (a secret)
//   APNS_BUNDLE_ID  apns-topic (default in.sirahdigital.difai)
//   APNS_ENV        production (TestFlight + App Store) | sandbox (Xcode runs)
// =============================================================================

export interface ApnsConfig {
  keyId: string;
  teamId: string;
  key: crypto.KeyObject;
  bundleId: string;
  host: string;
}

export const APNS_HOSTS = { production: 'api.push.apple.com', sandbox: 'api.sandbox.push.apple.com' } as const;

/** The .p8 key from env: base64 of the file (preferred) or the PEM text itself. */
export function parseP8(raw: string): crypto.KeyObject | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const pem = trimmed.includes('BEGIN PRIVATE KEY')
    ? trimmed.replace(/\\n/g, '\n')
    : Buffer.from(trimmed, 'base64').toString('utf8');
  try {
    const key = crypto.createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'ec') return null;
    return key;
  } catch {
    return null;
  }
}

let config: ApnsConfig | null | undefined;
function apnsConfig(): ApnsConfig | null {
  if (config !== undefined) return config;
  config = null;
  const keyId = env.APNS_KEY_ID.trim();
  const raw = env.APNS_KEY_P8.trim();
  if (!keyId || !raw) return config;
  const key = parseP8(raw);
  if (!key) {
    logger.warn('APNS_KEY_P8 is not a base64 .p8 (EC P-256) key: iPhone push is off');
    return config;
  }
  config = {
    keyId,
    teamId: env.APNS_TEAM_ID.trim() || 'K9NZMR7664',
    key,
    bundleId: env.APNS_BUNDLE_ID.trim() || 'in.sirahdigital.difai',
    host: env.APNS_ENV.trim().toLowerCase() === 'sandbox' ? APNS_HOSTS.sandbox : APNS_HOSTS.production,
  };
  return config;
}

export const apnsEnabled = (): boolean => !!apnsConfig();

/** Test hook: forget the parsed config, the cached JWT and the connection. */
export function resetApnsForTests(): void {
  config = undefined;
  cachedJwt = null;
  dropSession();
}

// ---- provider token (JWT) ----------------------------------------------------

/** ES256 JWT for APNs: header {alg, kid}, claims {iss = team, iat}. The
 *  signature is raw r||s (JOSE), not DER, hence dsaEncoding 'ieee-p1363'. */
export function apnsJwt(keyId: string, teamId: string, key: crypto.KeyObject, nowSec: number): string {
  const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const input = `${enc({ alg: 'ES256', kid: keyId })}.${enc({ iss: teamId, iat: nowSec })}`;
  const sig = crypto.sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${sig.toString('base64url')}`;
}

/** Apple refuses tokens older than 60 min and throttles refreshes more often
 *  than every 20 min: reuse one for 50 min. */
export const JWT_REUSE_MS = 50 * 60 * 1000;

let cachedJwt: { token: string; at: number } | null = null;
export function providerToken(cfg: ApnsConfig, nowMs = Date.now()): string {
  if (cachedJwt && nowMs - cachedJwt.at < JWT_REUSE_MS) return cachedJwt.token;
  cachedJwt = { token: apnsJwt(cfg.keyId, cfg.teamId, cfg.key, Math.floor(nowMs / 1000)), at: nowMs };
  return cachedJwt.token;
}

// ---- request -------------------------------------------------------------------

export interface ApnsMessage { title: string; body: string; url: string; tag?: string; badge?: number }

/** The JSON body: the alert, the default sound, and the same `url` the Android
 *  and web pushes carry (the app opens it when the notification is tapped). */
export function apnsPayload(msg: ApnsMessage): Record<string, unknown> {
  const aps: Record<string, unknown> = { alert: { title: msg.title, body: msg.body }, sound: 'default' };
  if (typeof msg.badge === 'number' && msg.badge >= 0) aps['badge'] = Math.floor(msg.badge);
  return { aps, url: msg.url };
}

/** Request headers for one device. apns-collapse-id (max 64 bytes) makes a
 *  repeat of the same notice replace the earlier one, like the Android tag. */
export function apnsHeaders(cfg: ApnsConfig, deviceToken: string, jwtToken: string, msg: Pick<ApnsMessage, 'tag'>, nowSec: number): http2.OutgoingHttpHeaders {
  const h: http2.OutgoingHttpHeaders = {
    ':method': 'POST',
    ':path': `/3/device/${deviceToken}`,
    authorization: `bearer ${jwtToken}`,
    'apns-topic': cfg.bundleId,
    'apns-push-type': 'alert',
    'apns-priority': '10',
    'apns-expiration': String(nowSec + 24 * 3600),
    'content-type': 'application/json',
  };
  const collapse = msg.tag ? Buffer.from(msg.tag).subarray(0, 64).toString('utf8').replace(/\uFFFD+$/, '') : '';
  if (collapse) h['apns-collapse-id'] = collapse;
  return h;
}

/** A device token as the app sends it: hex, 32 bytes today (Apple may grow it). */
export const isApnsDeviceToken = (t: string): boolean => /^[0-9a-fA-F]{64,200}$/.test(t);

const reasonOf = (body: string): string => {
  try { return String((JSON.parse(body) as { reason?: unknown }).reason ?? ''); } catch { return ''; }
};

/** Apple's answer for a token that will never work again: remove it. 410 =
 *  the app was removed / notifications turned off for good; BadDeviceToken =
 *  not a token of this environment; DeviceTokenNotForTopic = another app's. */
export function isDeadApnsToken(status: number, body: string): boolean {
  if (status === 410) return true;
  const reason = reasonOf(body);
  return status === 400 && (reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic');
}

// ---- one HTTP/2 connection, reopened after GOAWAY / errors -----------------------

let session: http2.ClientHttp2Session | null = null;
let sessionHost = '';

function dropSession(): void {
  const s = session;
  session = null;
  if (s && !s.destroyed) { try { s.close(); } catch { /* already gone */ } }
}

function getSession(host: string): http2.ClientHttp2Session {
  if (session && !session.closed && !session.destroyed && sessionHost === host) return session;
  dropSession();
  const s = http2.connect(`https://${host}:443`);
  const forget = () => { if (session === s) session = null; };
  s.on('goaway', forget);
  s.on('close', forget);
  s.on('error', (err) => { forget(); logger.warn({ err: err.message }, 'APNs connection error'); });
  // Close an idle connection after 15 min; the next send opens a new one.
  s.setTimeout(15 * 60 * 1000, () => { forget(); s.close(); });
  s.unref(); // never keeps the process alive on shutdown
  session = s;
  sessionHost = host;
  return s;
}

function post(cfg: ApnsConfig, deviceToken: string, msg: ApnsMessage): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    let s: http2.ClientHttp2Session;
    try { s = getSession(cfg.host); } catch (err) { reject(err); return; }
    const headers = apnsHeaders(cfg, deviceToken, providerToken(cfg), msg, Math.floor(Date.now() / 1000));
    const req = s.request(headers);
    let status = 0;
    let body = '';
    const timer = setTimeout(() => { req.close(http2.constants.NGHTTP2_CANCEL); reject(new Error('APNs timed out')); }, 15_000);
    req.setEncoding('utf8');
    req.on('response', (h) => { status = Number(h[':status'] ?? 0); });
    req.on('data', (c: string) => { body += c; });
    req.on('end', () => { clearTimeout(timer); resolve({ status, body }); });
    req.on('error', (err) => { clearTimeout(timer); reject(err); });
    req.end(JSON.stringify(apnsPayload(msg)));
  });
}

export type ApnsResult = 'sent' | 'gone' | 'failed' | 'off';

export async function sendApns(deviceToken: string, msg: ApnsMessage): Promise<ApnsResult> {
  const cfg = apnsConfig();
  if (!cfg) return 'off';
  if (!isApnsDeviceToken(deviceToken)) return 'gone';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { status, body } = await post(cfg, deviceToken, msg);
      if (status === 200) return 'sent';
      if (isDeadApnsToken(status, body)) return 'gone';
      const reason = reasonOf(body);
      // A stale provider token: sign a new one and try once more.
      if (status === 403 && reason === 'ExpiredProviderToken' && attempt === 0) { cachedJwt = null; continue; }
      logger.warn({ status, reason }, 'APNs send failed');
      return 'failed';
    } catch (err) {
      // A connection Apple closed under us (GOAWAY, reset): reconnect once.
      dropSession();
      if (attempt === 0) continue;
      logger.warn({ err: (err as Error).message }, 'APNs send error');
      return 'failed';
    }
  }
  return 'failed';
}
