import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/store/auth';
import { apiBase } from './origin';

/**
 * First-party analytics (build-docs/features/admin-analytics.md): page views
 * and two funnel events to POST /api/t, and while signed in a heartbeat every
 * minute the app is in view to POST /api/t/active (who is active, DAU/WAU/MAU).
 *
 * Same storage keys as the SEO-page snippet (seo/track.mjs): localStorage
 * difai-vid (random visitor id), sessionStorage difai-sid (30 min idle = new
 * session). Sends nothing under Global Privacy Control / Do Not Track, on
 * /admin and /blogs pages, for superadmins and act-as sessions, or in a browser where a
 * superadmin has signed in (difai-track-off). Never throws, never blocks.
 */

const VID_KEY = 'difai-vid';
const SID_KEY = 'difai-sid';
const OFF_KEY = 'difai-track-off';
const STARTED_KEY = 'difai-signup-started';
const IDLE_MS = 30 * 60_000;
export const HEARTBEAT_MS = 60_000;
const ID = /^[A-Za-z0-9_-]{8,64}$/;

type Platform = 'web' | 'android' | 'ios';
type EventType = 'page_view' | 'signup_started' | 'demo_opened';

let currentPath = '/';

function platform(): Platform {
  const p = Capacitor.getPlatform();
  return p === 'android' || p === 'ios' ? p : 'web';
}

const rid = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

/** True when nothing may be sent from this browser / app. */
export function trackingOff(): boolean {
  try {
    const n = (typeof navigator !== 'undefined' ? navigator : {}) as Partial<Navigator> & { globalPrivacyControl?: boolean };
    const w = (typeof window !== 'undefined' ? window : {}) as { doNotTrack?: string };
    if (n.globalPrivacyControl === true || n.doNotTrack === '1' || w.doNotTrack === '1') return true;
    return localStorage.getItem(OFF_KEY) === '1';
  } catch {
    return true;
  }
}

/** A superadmin signed in here: this browser's visits are the owner's, not prospects'. */
export function markInternalBrowser(): void {
  try { localStorage.setItem(OFF_KEY, '1'); } catch { /* storage blocked */ }
}

/** The visitor id, made on first use. Undefined when tracking is off or storage is blocked. */
export function visitorId(): string | undefined {
  if (trackingOff()) return undefined;
  try {
    let vid = localStorage.getItem(VID_KEY);
    if (!vid || !ID.test(vid)) { vid = rid(); localStorage.setItem(VID_KEY, vid); }
    return vid;
  } catch {
    return undefined;
  }
}

/** The session id; `fresh` = this call started a new session. Touching it keeps the session alive. */
function session(): { sid: string; fresh: boolean } | null {
  try {
    const now = Date.now();
    let s: { id?: string; at?: number } | null = null;
    try { s = JSON.parse(sessionStorage.getItem(SID_KEY) ?? 'null'); } catch { s = null; }
    const fresh = !s?.id || !ID.test(s.id) || !(now - (s.at ?? 0) < IDLE_MS);
    const id = fresh ? rid() : s!.id!;
    sessionStorage.setItem(SID_KEY, JSON.stringify({ id, at: now }));
    return { sid: id, fresh };
  } catch {
    return null;
  }
}

/** Where this session came from: only sent on its first event. Click ids as booleans only. */
function landingSource(): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    if (host && host !== location.hostname && !/(^|\.)difai\.in$/.test(host) && host !== 'localhost') out.ref = host.slice(0, 253);
  } catch { /* no referrer */ }
  const q = new URLSearchParams(location.search);
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
    const v = q.get(k);
    if (v) out[k] = v.slice(0, 100);
  }
  if (q.get('fbclid')) out.fbclid = true;
  if (q.get('gclid')) out.gclid = true;
  const rc = q.get('ref');
  if (rc && /^[A-Za-z0-9_-]{1,40}$/.test(rc)) out.refCode = rc;
  return out;
}

/** DifAi's own people at work: the admin panel and the blog manager app. */
const isAdminPath = (path: string) => /^\/(admin|blogs)(\/|$)/.test(path);
const width = () => Math.min(20000, Math.round(window.innerWidth || 0));

/** The customer's session token for a beacon: null when signed out, for superadmins and act-as. */
function beaconToken(): string | null {
  const { token, user, actAs } = useAuthStore.getState();
  return token && user && !user.isSuperadmin && !actAs ? token : null;
}

function sendBeacon(url: string, json: string): void {
  try {
    // text/plain: a "simple" request, no CORS preflight from the native apps.
    if (navigator.sendBeacon?.(url, new Blob([json], { type: 'text/plain' }))) return;
  } catch { /* fall through */ }
  try {
    void fetch(url, { method: 'POST', body: json, keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => undefined);
  } catch { /* offline, blocked */ }
}

function send(body: object): void {
  const url = `${apiBase()}/api/t`;
  const json = JSON.stringify(body);
  // Signed in: the usual Bearer header goes with it (sendBeacon cannot carry
  // one), so the server links the session to this user (admin-accuracy.md,
  // fix round 3). The apps' visits were anonymous when only the heartbeat
  // linked them. No keepalive: a keepalive request may not be preflighted.
  // If it cannot go out, the anonymous beacon still counts the visit.
  const token = beaconToken();
  if (token) {
    try {
      void fetch(url, { method: 'POST', body: json, headers: { 'content-type': 'text/plain', authorization: `Bearer ${token}` } })
        .catch(() => sendBeacon(url, json));
      return;
    } catch { /* fall through */ }
  }
  sendBeacon(url, json);
}

/** Link tokens never go into page-view records (co-counsel handover, member
 *  invite, e-sign): the page name is kept, the token is replaced. */
export function scrubPath(path: string): string {
  return path.replace(/^\/(co-counsel\/accept|invite|sign)\/[^/?#]+/, '/$1/:token');
}

function sendEvent(type: EventType, path: string): void {
  if (isAdminPath(path)) return;
  const vid = visitorId();
  const s = vid ? session() : null;
  if (!vid || !s) return;
  send({ vid, sid: s.sid, type, path: scrubPath(path).slice(0, 300), platform: platform(), w: width(), ...(s.fresh ? landingSource() : {}) });
}

/** One page view (the route hook calls it on every route change). */
export function trackPageView(path: string): void {
  currentPath = path;
  sendEvent('page_view', path);
}

/** Funnel events: the sign-up form opened (once a session), the demo booker opened. */
export function trackEvent(type: 'signup_started' | 'demo_opened'): void {
  if (internalSession()) return;
  if (type === 'signup_started') {
    try {
      const sid = sessionStorage.getItem(SID_KEY);
      if (sid && sessionStorage.getItem(STARTED_KEY) === sid) return;
      sendEvent(type, currentPath);
      sessionStorage.setItem(STARTED_KEY, sessionStorage.getItem(SID_KEY) ?? '');
      return;
    } catch { /* storage blocked */ }
  }
  sendEvent(type, currentPath);
}

function internalSession(): boolean {
  const { user, actAs } = useAuthStore.getState();
  return !!user?.isSuperadmin || !!actAs;
}

/** Signed-in heartbeat. Plain fetch, not the api client: a failed heartbeat must
 *  never show the "network trouble" notice or sign anyone out. */
export function sendHeartbeat(): void {
  const { token, user, actAs } = useAuthStore.getState();
  // Sales staff are not customers (and /api/t/active refuses their tokens); /sales records their last seen itself.
  if (!token || !user || user.isSuperadmin || user.salesRole || actAs || isAdminPath(currentPath)) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const vid = visitorId();
  const s = vid ? session() : null;
  if (!vid || !s) return;
  try {
    void fetch(`${apiBase()}/api/t/active`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ vid, sid: s.sid, path: currentPath.slice(0, 300), platform: platform(), w: width() }),
    }).catch(() => undefined);
  } catch { /* offline */ }
}

/** The one hook App.tsx calls: page views on route changes, heartbeat while signed in. */
export function useTrack(pathname: string): void {
  const userId = useAuthStore((s) => s.user?.id);
  const superadmin = useAuthStore((s) => !!s.user?.isSuperadmin);
  const actAs = useAuthStore((s) => !!s.actAs);
  const internal = superadmin || actAs;

  useEffect(() => { if (superadmin) markInternalBrowser(); }, [superadmin]);

  useEffect(() => {
    currentPath = pathname;
    if (!internal) trackPageView(pathname);
  }, [pathname, internal]);

  useEffect(() => {
    if (!userId || internal) return;
    sendHeartbeat();
    const timer = window.setInterval(sendHeartbeat, HEARTBEAT_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') sendHeartbeat(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [userId, internal]);
}
