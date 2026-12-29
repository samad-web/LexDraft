/**
 * Validation and clean-up for the public analytics beacon POST /api/t and the
 * signed-in heartbeat POST /api/t/active (build-docs/features/admin-analytics.md).
 * Pure functions: no database, no clock.
 *
 * Nothing here keeps an IP address or a user agent: the user agent is only
 * read to drop bots and to guess a device class when the screen width is missing.
 */
import { z } from 'zod';
import type { TrackBeacon, TrafficChannel, TrafficDevice, TrafficPlatform } from '@lexdraft/types';
import { classifyChannel, sourceName } from './traffic-channel';
import { VID } from './came-from';

/** Bodies bigger than this are not read at all. */
export const BEACON_MAX_BYTES = 4096;

const PLATFORMS = ['web', 'android', 'ios'] as const;
const EVENT_TYPES = ['page_view', 'signup_started', 'demo_opened', 'heartbeat'] as const;

/** Strip control characters, trim and cut to `max` (over-long text is cut, never refused). */
const text = (max: number) => z.string().max(2000).transform((v) => v.replace(/\p{Cc}/gu, '').trim().slice(0, max));
const id = z.string().regex(VID);

/** One beacon (TrackBeacon). Strict: unknown keys refuse the beacon (silently, 204). */
export const BeaconSchema = z.object({
  vid: id,
  sid: id,
  type: z.enum(EVENT_TYPES),
  path: z.string().max(2000),
  ref: text(253).optional(),
  utm_source: text(100).optional(),
  utm_medium: text(100).optional(),
  utm_campaign: text(100).optional(),
  utm_term: text(100).optional(),
  utm_content: text(100).optional(),
  fbclid: z.boolean().optional(),
  gclid: z.boolean().optional(),
  refCode: text(40).optional(),
  platform: z.enum(PLATFORMS),
  w: z.number().int().min(0).max(20000).optional(),
}).strict();

/** Body of POST /api/t/active (signed in, every ~60 s while the app is in view). */
export const HeartbeatSchema = z.object({
  vid: id,
  sid: id,
  path: z.string().max(2000),
  platform: z.enum(PLATFORMS),
  w: z.number().int().min(0).max(20000).optional(),
}).strict();
export type Heartbeat = z.infer<typeof HeartbeatSchema>;

const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|scrape|facebookexternalhit|meta-externalagent|embedly|preview|headless|lighthouse|pagespeed|pingdom|uptime|monitor|curl\/|wget|python|java\/|okhttp|httpclient|go-http|axios|node-fetch|undici|postman|insomnia|phantomjs|selenium|puppeteer|playwright/i;

/** True for crawlers, link previews, uptime checks and scripts (and an empty user agent). */
export function isBot(ua: string | undefined | null): boolean {
  if (!ua || ua.length < 10) return true;
  return BOT_UA.test(ua);
}

/** Device class from the screen width (CSS px), else a guess from the user agent. */
export function deviceClass(w: number | undefined, ua: string | undefined | null, platform: TrafficPlatform): TrafficDevice {
  const phoneUa = /iPhone|iPod|Android.*Mobile|Mobile.*Firefox|Windows Phone/i.test(ua ?? '');
  const tabletUa = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua ?? '');
  if (typeof w === 'number' && w > 0) {
    if (phoneUa || w < 768) return 'mobile';
    if (w < 1024 || tabletUa) return 'tablet';
    return platform === 'web' ? 'desktop' : 'tablet';
  }
  if (phoneUa) return 'mobile';
  if (tabletUa) return 'tablet';
  return platform === 'web' ? 'desktop' : 'mobile';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** First segments whose next segment is a secret token (share, sign, invite, invoice links). */
const TOKEN_PARENTS = new Set(['s', 'i', 'sign', 'invite', 'invitations', 'reset-password', 'verify', 'co-counsel', 'esign']);

/**
 * A page path safe to store and group by: path only (no query or hash), at most
 * 200 characters, ids and secret tokens replaced by :id / :token. Null when the
 * path is not a DifAi page or is an admin page (never tracked).
 */
export function cleanPath(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  let p = raw.replace(/\p{Cc}/gu, '').trim().split(/[?#]/)[0] ?? '';
  if (!p.startsWith('/') || p.startsWith('//')) return null;
  try { p = decodeURI(p); } catch { /* keep as sent */ }
  const segs = p.split('/');
  for (let i = 1; i < segs.length; i++) {
    const s = segs[i]!;
    if (!s) continue;
    if (UUID.test(s) || /^\d{3,}$/.test(s)) segs[i] = ':id';
    else if (i >= 2 && TOKEN_PARENTS.has(segs[i - 1]!.toLowerCase())) segs[i] = ':token';
    else if (s.length >= 16 && /^[A-Za-z0-9_-]+$/.test(s) && /\d/.test(s) && /[A-Z]/.test(s)) segs[i] = ':token';
  }
  p = segs.join('/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  p = p.slice(0, 200);
  if (/^\/admin(\/|$)/i.test(p)) return null;
  return p;
}

const HOST = /^[a-z0-9.-]{1,253}$/;
const OWN_HOST = /(^|\.)difai\.in$|^difai\.sirahdigital\.in$|^localhost$|^127\.0\.0\.1$/;

/** Referrer host only, lower case; our own hosts and junk become undefined. */
export function cleanRefHost(raw: string | undefined): string | undefined {
  const h = raw?.toLowerCase();
  if (!h || !HOST.test(h) || OWN_HOST.test(h)) return undefined;
  return h;
}

export interface SessionStart {
  channel: TrafficChannel;
  source: string;
  medium: string | null;
  campaign: string | null;
  term: string | null;
  content: string | null;
  refHost: string | null;
  refCode: string | null;
  landingPath: string | null;
  platform: TrafficPlatform;
  device: TrafficDevice;
}

/** What a session row starts with: the channel decided once from this (first) beacon. */
export function sessionStartOf(b: z.infer<typeof BeaconSchema>, ua: string | undefined | null): SessionStart {
  const refHost = cleanRefHost(b.ref);
  const refCode = b.refCode && /^[A-Za-z0-9_-]{1,40}$/.test(b.refCode) ? b.refCode : undefined;
  const input = {
    ref: refHost, utm_source: b.utm_source || undefined, utm_medium: b.utm_medium || undefined,
    utm_campaign: b.utm_campaign || undefined, fbclid: b.fbclid, gclid: b.gclid, refCode, platform: b.platform,
  };
  return {
    channel: classifyChannel(input),
    source: sourceName(input).slice(0, 100),
    medium: b.utm_medium || null,
    campaign: b.utm_campaign || null,
    term: b.utm_term || null,
    content: b.utm_content || null,
    refHost: refHost ?? null,
    refCode: refCode ?? null,
    landingPath: cleanPath(b.path),
    platform: b.platform,
    device: deviceClass(b.w, ua, b.platform),
  };
}

/**
 * Body of a beacon as it arrives: JSON already parsed (application/json), or a
 * string (navigator.sendBeacon sends text/plain). Null when it is not a valid
 * TrackBeacon or is too big; the route answers 204 either way.
 */
export function parseBeacon(body: unknown): (z.infer<typeof BeaconSchema> & TrackBeacon) | null {
  let raw: unknown = body;
  if (typeof body === 'string') {
    if (body.length > BEACON_MAX_BYTES) return null;
    try { raw = JSON.parse(body); } catch { return null; }
  } else if (Buffer.isBuffer(body)) {
    if (body.length > BEACON_MAX_BYTES) return null;
    try { raw = JSON.parse(body.toString('utf8')); } catch { return null; }
  }
  const r = BeaconSchema.safeParse(raw);
  return r.success ? (r.data as z.infer<typeof BeaconSchema> & TrackBeacon) : null;
}
