/**
 * The owner's Google Calendar, for DifAi's own demo booking page (owner
 * 2026-12-27: "should show according to our application UI"). Plain REST
 * calls, no SDK: OAuth code -> refresh token (once, by a superadmin), then
 * free/busy and event insert with a Google Meet link.
 */
import { env } from '../env';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3';

export const CALENDAR_SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];

export class GoogleCalendarError extends Error {
  constructor(message: string, readonly status: number, readonly reconnect = false) { super(message); }
}

function client(): { id: string; secret: string } {
  return { id: env.GOOGLE_CALENDAR_CLIENT_ID || env.googleClientIds[0] || '', secret: env.GOOGLE_CALENDAR_CLIENT_SECRET };
}

/** True when the server has what it needs to connect a calendar. */
export function calendarConfigured(): boolean {
  const c = client();
  return !!c.id && !!c.secret;
}

export function calendarRedirectUri(): string {
  return `${env.webPublicBaseUrl.replace(/\/$/, '')}/api/demo/google-callback`;
}

export function calendarAuthUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: client().id,
    redirect_uri: calendarRedirectUri(),
    response_type: 'code',
    scope: CALENDAR_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `${AUTH_URL}?${q.toString()}`;
}

async function tokenCall(body: Record<string, string>): Promise<Record<string, unknown>> {
  const c = client();
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, ...body }).toString(),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(json.error ?? res.status);
    throw new GoogleCalendarError(`Google token error: ${code}`, res.status, code === 'invalid_grant');
  }
  return json;
}

/** Code from the consent screen -> refresh token + the Google account's email. */
export async function exchangeCalendarCode(code: string): Promise<{ refreshToken: string; email: string | null; scopes: string[] }> {
  const t = await tokenCall({ code, grant_type: 'authorization_code', redirect_uri: calendarRedirectUri() });
  const refreshToken = typeof t.refresh_token === 'string' ? t.refresh_token : '';
  if (!refreshToken) throw new GoogleCalendarError('Google did not return a refresh token. Remove DifAi from your Google account permissions and connect again.', 400);
  let email: string | null = null;
  if (typeof t.id_token === 'string') {
    // Straight from Google's token endpoint over TLS: the payload is trusted.
    try { email = (JSON.parse(Buffer.from(t.id_token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { email?: string }).email ?? null; } catch { /* no email */ }
  }
  const scopes = typeof t.scope === 'string' ? t.scope.split(' ') : [];
  return { refreshToken, email, scopes };
}

const accessCache = new Map<string, { token: string; until: number }>();

export async function calendarAccessToken(refreshToken: string): Promise<string> {
  const hit = accessCache.get(refreshToken);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const t = await tokenCall({ refresh_token: refreshToken, grant_type: 'refresh_token' });
  const token = String(t.access_token ?? '');
  accessCache.set(refreshToken, { token, until: Date.now() + Number(t.expires_in ?? 3000) * 1000 });
  return token;
}

async function api<T>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new GoogleCalendarError(`Google Calendar: ${json.error?.message ?? res.status}`, res.status, res.status === 401);
  return json;
}

export interface Busy { start: Date; end: Date }

/** Busy times on the primary calendar between two instants. */
export async function calendarBusy(token: string, from: Date, to: Date): Promise<Busy[]> {
  const r = await api<{ calendars?: Record<string, { busy?: Array<{ start: string; end: string }> }> }>(token, 'POST', '/freeBusy', {
    timeMin: from.toISOString(), timeMax: to.toISOString(), timeZone: 'Asia/Kolkata', items: [{ id: 'primary' }],
  });
  const busy = r.calendars?.primary?.busy ?? [];
  return busy.map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
}

/** Creates the event with a Meet link; Google emails the invite to the guest. */
export async function calendarInsertEvent(token: string, ev: {
  start: Date; end: Date; summary: string; description: string; guest: { email: string; name: string }; requestId: string;
}): Promise<{ id: string; meetUrl: string | null; htmlLink: string | null }> {
  const r = await api<{ id: string; hangoutLink?: string; htmlLink?: string; conferenceData?: { entryPoints?: Array<{ entryPointType: string; uri: string }> } }>(
    token, 'POST', '/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all', {
      summary: ev.summary,
      description: ev.description,
      start: { dateTime: ev.start.toISOString(), timeZone: 'Asia/Kolkata' },
      end: { dateTime: ev.end.toISOString(), timeZone: 'Asia/Kolkata' },
      attendees: [{ email: ev.guest.email, displayName: ev.guest.name }],
      guestsCanInviteOthers: false,
      reminders: { useDefault: true },
      conferenceData: { createRequest: { requestId: ev.requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
    });
  const meet = r.hangoutLink ?? r.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ?? null;
  return { id: r.id, meetUrl: meet, htmlLink: r.htmlLink ?? null };
}
