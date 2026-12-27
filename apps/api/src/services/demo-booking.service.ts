/**
 * DifAi's own demo booking (owner 2026-12-27: the Google booking box should
 * look like the app). Slots = the demo hours set here, minus anything busy on
 * the owner's Google Calendar; a booking creates the calendar event with a
 * Google Meet link (Google emails the invite) and a row in demo_requests.
 * Settings live in platform_settings['demo_booking']; the refresh token is
 * encrypted with FIELD_ENCRYPTION_KEY. Not connected = the page keeps the
 * Google embed.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { BadRequestError, ConflictError, HttpError } from '../lib/errors';
import { decryptField, encryptField } from '../lib/field-crypto';
import {
  calendarAccessToken, calendarAuthUrl, calendarBusy, calendarConfigured, calendarInsertEvent,
  exchangeCalendarCode, GoogleCalendarError,
} from '../lib/google-calendar';
import { demoRequestsService } from './demo-requests.service';

const KEY = 'demo_booking';
export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export type DemoHours = Record<Weekday, Array<[string, string]>>;

/** Until the owner sets their own: Mon-Sat 10-1 and 2-7 (IST). */
export const DEFAULT_HOURS: DemoHours = {
  sun: [],
  mon: [['10:00', '13:00'], ['14:00', '19:00']],
  tue: [['10:00', '13:00'], ['14:00', '19:00']],
  wed: [['10:00', '13:00'], ['14:00', '19:00']],
  thu: [['10:00', '13:00'], ['14:00', '19:00']],
  fri: [['10:00', '13:00'], ['14:00', '19:00']],
  sat: [['10:00', '13:00'], ['14:00', '19:00']],
};
export const DEFAULT_MINUTES = 45;
const IST_OFFSET_MIN = 330; // India has no daylight saving
export const NOTICE_MINUTES = 180;
export const HORIZON_DAYS = 30;

interface Stored {
  refreshToken?: string | null;
  email?: string | null;
  connectedAt?: string | null;
  hours?: DemoHours;
  minutes?: number;
}

async function load(): Promise<Stored> {
  const sql = db();
  if (!sql) return {};
  const [r] = await sql<{ value: Stored }[]>`select value from platform_settings where key = ${KEY}`;
  return r?.value ?? {};
}

async function save(next: Stored, by: string | null): Promise<void> {
  const sql = db();
  if (!sql) throw new Error('Database not configured');
  await sql`
    insert into platform_settings (key, value, updated_at, updated_by)
    values (${KEY}, ${sql.json(next as never)}, now(), ${by}::uuid)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
  slotCache = null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** The IST calendar date of an instant, as y / month(0-11) / day. */
function istDay(d: Date): { y: number; m: number; d: number } {
  const t = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}
/** IST wall-clock minutes on a date -> the instant. Day overflow rolls over. */
function istInstant(y: number, m: number, d: number, minutes: number): Date {
  return new Date(Date.UTC(y, m, d, 0, minutes) - IST_OFFSET_MIN * 60_000);
}

export function validHours(h: unknown): h is DemoHours {
  if (!h || typeof h !== 'object') return false;
  return WEEKDAYS.every((w) => {
    const ranges = (h as Record<string, unknown>)[w];
    return Array.isArray(ranges) && ranges.length <= 6 && ranges.every((r) =>
      Array.isArray(r) && r.length === 2 && HHMM.test(String(r[0])) && HHMM.test(String(r[1])) && toMin(r[0]) < toMin(r[1]));
  });
}

/** Every slot start in the demo hours from `now` (plus notice) for `days` IST days. */
export function candidateSlots(hours: DemoHours, minutes: number, now: Date, days = HORIZON_DAYS): Array<{ date: string; start: Date }> {
  const out: Array<{ date: string; start: Date }> = [];
  const earliest = now.getTime() + NOTICE_MINUTES * 60_000;
  const today = istDay(now);
  for (let i = 0; i < days; i++) {
    const noon = new Date(Date.UTC(today.y, today.m, today.d + i, 12));
    const wd = WEEKDAYS[noon.getUTCDay()]!;
    const date = `${noon.getUTCFullYear()}-${pad(noon.getUTCMonth() + 1)}-${pad(noon.getUTCDate())}`;
    for (const [a, b] of hours[wd] ?? []) {
      for (let t = toMin(a); t + minutes <= toMin(b); t += minutes) {
        const start = istInstant(today.y, today.m, today.d + i, t);
        if (start.getTime() >= earliest) out.push({ date, start });
      }
    }
  }
  return out;
}

const overlaps = (s: Date, e: Date, busy: Array<{ start: Date; end: Date }>) =>
  busy.some((b) => b.start < e && b.end > s);

let slotCache: { at: number; value: SlotsResponse } | null = null;
const inFlight = new Set<string>();

export interface SlotsResponse { minutes: number; timeZone: 'Asia/Kolkata'; days: Array<{ date: string; slots: string[] }> }

async function token(s: Stored): Promise<string> {
  const rt = decryptField(s.refreshToken ?? null);
  if (!rt) throw new HttpError(503, 'Demo booking is not available right now. Please try again later.', { code: 'demo_calendar_off' });
  try {
    return await calendarAccessToken(rt);
  } catch (err) {
    if (err instanceof GoogleCalendarError && err.reconnect) {
      // Access was withdrawn: drop it so the page falls back to Google's own booking page.
      logger.error({ err }, 'demo calendar: Google access revoked, disconnecting');
      await save({ ...s, refreshToken: null }, null).catch(() => undefined);
    }
    throw new HttpError(503, 'Demo booking is not available right now. Please try again later.', { code: 'demo_calendar_off' });
  }
}

const IST_LABEL = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
});

function eventDescription(minutes: number, b: { name: string; email: string; phone?: string; firmName?: string; notes?: string }): string {
  return [
    'Booked by',
    b.name, b.email, ...(b.phone ? [b.phone] : []),
    ...(b.firmName ? ['', `Firm or chambers: ${b.firmName}`] : []),
    ...(b.notes ? ['', `Wants to see: ${b.notes}`] : []),
    '',
    `A ${minutes}-minute guided walkthrough of DifAi, live on Google Meet.`,
    '',
    "We'll show you the parts that matter most for your practice:",
    '• AI drafting: complaints, affidavits, notices, bail applications and more, in the format Indian courts expect',
    '• Case diary: your hearings, deadlines and matters in one place',
    '• eCourts tracking: case status and next dates, updated for you',
    '',
    "Bring a matter you're working on (no client details needed) and we'll draft it with you during the call.",
    '',
    'Booked on difai.in',
  ].join('\n');
}

export const demoBookingService = {
  /** For the superadmin page. */
  async status() {
    const s = await load();
    return {
      configured: calendarConfigured(),
      connected: calendarConfigured() && !!s.refreshToken,
      email: s.email ?? null,
      connectedAt: s.connectedAt ?? null,
      hours: s.hours ?? DEFAULT_HOURS,
      minutes: s.minutes ?? DEFAULT_MINUTES,
    };
  },

  /** For the public page: DifAi's booker or Google's embed. */
  async publicStatus(): Promise<{ enabled: boolean; minutes: number }> {
    const s = await load();
    return { enabled: calendarConfigured() && !!s.refreshToken, minutes: s.minutes ?? DEFAULT_MINUTES };
  },

  connectUrl(userId: string): string {
    if (!calendarConfigured()) {
      throw new HttpError(503, 'The Google key for the calendar is not on the server yet.', { code: 'demo_calendar_unconfigured' });
    }
    const state = jwt.sign({ purpose: 'demo-calendar', uid: userId }, env.JWT_SECRET, { expiresIn: '15m' });
    return calendarAuthUrl(state);
  },

  async finishConnect(code: string, state: string): Promise<string | null> {
    let uid: string;
    try {
      const c = jwt.verify(state, env.JWT_SECRET) as { purpose?: string; uid?: string };
      if (c.purpose !== 'demo-calendar' || !c.uid) throw new Error('bad state');
      uid = c.uid;
    } catch {
      throw new BadRequestError('This connect link has expired. Start again from the admin page.');
    }
    const t = await exchangeCalendarCode(code);
    if (!t.scopes.includes('https://www.googleapis.com/auth/calendar.events')) {
      throw new BadRequestError('Calendar access was not granted. Tick the calendar boxes on the Google screen.');
    }
    const s = await load();
    await save({ ...s, refreshToken: encryptField(t.refreshToken), email: t.email, connectedAt: new Date().toISOString() }, uid);
    logger.info({ email: t.email }, 'demo calendar connected');
    return t.email;
  },

  async disconnect(by: string): Promise<void> {
    const s = await load();
    await save({ ...s, refreshToken: null, email: null, connectedAt: null }, by);
  },

  async updateSettings(input: { hours: DemoHours; minutes: number }, by: string) {
    if (!validHours(input.hours)) throw new BadRequestError('Hours must be HH:MM ranges, start before end.');
    if (![15, 20, 30, 45, 60, 90].includes(input.minutes)) throw new BadRequestError('Choose 15, 20, 30, 45, 60 or 90 minutes.');
    const s = await load();
    await save({ ...s, hours: input.hours, minutes: input.minutes }, by);
    return demoBookingService.status();
  },

  /** Free slots for the next HORIZON_DAYS, grouped by IST date. Cached 60 s. */
  async slots(): Promise<SlotsResponse> {
    if (slotCache && Date.now() - slotCache.at < 60_000) return slotCache.value;
    const s = await load();
    const minutes = s.minutes ?? DEFAULT_MINUTES;
    const now = new Date();
    const cands = candidateSlots(s.hours ?? DEFAULT_HOURS, minutes, now);
    const busy = cands.length
      ? await calendarBusy(await token(s), cands[0]!.start, new Date(cands[cands.length - 1]!.start.getTime() + minutes * 60_000))
      : [];
    const byDate = new Map<string, string[]>();
    for (const c of cands) {
      const end = new Date(c.start.getTime() + minutes * 60_000);
      if (overlaps(c.start, end, busy)) continue;
      byDate.set(c.date, [...(byDate.get(c.date) ?? []), c.start.toISOString()]);
    }
    const value: SlotsResponse = { minutes, timeZone: 'Asia/Kolkata', days: [...byDate].map(([date, slots]) => ({ date, slots })) };
    slotCache = { at: Date.now(), value };
    return value;
  },

  async book(input: { start: string; name: string; email: string; phone?: string; firmName?: string; notes?: string },
    meta: { ipAddress?: string | null; userAgent?: string | null }) {
    const s = await load();
    const minutes = s.minutes ?? DEFAULT_MINUTES;
    const start = new Date(input.start);
    if (Number.isNaN(start.getTime())) throw new BadRequestError('Choose a time.');
    const isSlot = candidateSlots(s.hours ?? DEFAULT_HOURS, minutes, new Date()).some((c) => c.start.getTime() === start.getTime());
    if (!isSlot) throw new ConflictError('That time is no longer available. Pick another one.', { code: 'slot_gone' });
    const end = new Date(start.getTime() + minutes * 60_000);
    const key = start.toISOString();
    if (inFlight.has(key)) throw new ConflictError('Someone is booking that time right now. Pick another one.', { code: 'slot_gone' });
    inFlight.add(key);
    try {
      const tk = await token(s);
      if (overlaps(start, end, await calendarBusy(tk, start, end))) {
        slotCache = null;
        throw new ConflictError('That time was just taken. Pick another one.', { code: 'slot_gone' });
      }
      const ev = await calendarInsertEvent(tk, {
        start, end,
        summary: `DifAi demo (${input.name})`,
        description: eventDescription(minutes, input),
        guest: { email: input.email, name: input.name },
        requestId: crypto.randomUUID(),
      });
      slotCache = null;
      const when = `${IST_LABEL.format(start)} IST`;
      await demoRequestsService.create({
        name: input.name, email: input.email, firmName: input.firmName, phone: input.phone,
        preferredTime: when.slice(0, 120),
        message: [input.notes, ev.meetUrl ? `Meet: ${ev.meetUrl}` : null].filter(Boolean).join('\n').slice(0, 2000) || undefined,
        demoType: 'schedule',
      }, meta).catch((err: unknown) => logger.error({ err }, 'demo booked in Google but not saved to demo_requests'));
      return { start: start.toISOString(), end: end.toISOString(), minutes, meetUrl: ev.meetUrl, when };
    } catch (err) {
      if (err instanceof GoogleCalendarError) {
        logger.error({ err }, 'demo booking: Google Calendar call failed');
        throw new HttpError(503, 'We could not book that just now. Please try again, or pick another time.', { code: 'demo_calendar_error' });
      }
      throw err;
    } finally {
      inFlight.delete(key);
    }
  },
};
