/**
 * DifAi's own demo booking form (owner 2026-12-27: "should show according to
 * our application UI", then the NUSI form as the model). The visitor proves
 * their WhatsApp number with a code, picks a day and time, and books.
 *
 * Free times = the demo hours set in the admin, minus calls already booked,
 * minus busy times on the owner's Google Calendar when one is connected.
 * With a sales team (sales-team.md) a time holds one booking per available
 * staff member working at that time (their hours and time off, Phase 2;
 * the owner's calendar then no longer blocks it; when nobody works at a
 * time the owner takes it, one booking, calendar counted), checked under an
 * advisory lock, and each booking becomes a meeting for a free rep
 * (sales-team/demo.ts). Without staff: one booking per time, as before.
 * Every booking is saved in demo_requests and emailed to
 * the visitor and the owner with a calendar file. With Google Calendar
 * connected the call also goes on that calendar with a Meet link (Google
 * emails the invite). Settings: platform_settings['demo_booking']; the
 * refresh token is encrypted with FIELD_ENCRYPTION_KEY.
 */
import { afterDemoBooked, slotCapacity, slotPlanner } from './sales-team/demo';
import type { Sql } from './sales/leads.repo';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { CameFrom } from '@lexdraft/types';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { BadRequestError, ConflictError, HttpError, UnauthorizedError } from '../lib/errors';
import { decryptField, encryptField } from '../lib/field-crypto';
import {
  calendarAccessToken, calendarAuthUrl, calendarBusy, calendarConfigured, calendarInsertEvent,
  exchangeCalendarCode, GoogleCalendarError,
} from '../lib/google-calendar';
import { emailService } from './email.service';
import { phoneOtpService } from './phone-otp.service';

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

/** How many of the booked calls overlap a slot. */
const overlapCount = (s: Date, e: Date, busy: Array<{ start: Date; end: Date }>) =>
  busy.filter((b) => b.start < e && b.end > s).length;

let slotCache: { at: number; value: SlotsResponse } | null = null;

export interface SlotsResponse { minutes: number; timeZone: 'Asia/Kolkata'; days: Array<{ date: string; slots: string[] }> }

/** Google access token, or null when no calendar is connected / Google fails
 *  (the form keeps working on the demo hours alone). */
async function googleToken(s: Stored): Promise<string | null> {
  const rt = calendarConfigured() ? decryptField(s.refreshToken ?? null) : null;
  if (!rt) return null;
  try {
    return await calendarAccessToken(rt);
  } catch (err) {
    logger.error({ err }, 'demo calendar: Google token failed, booking without the calendar');
    if (err instanceof GoogleCalendarError && err.reconnect) {
      await save({ ...s, refreshToken: null }, null).catch(() => undefined);
    }
    return null;
  }
}

async function googleBusy(token: string | null, from: Date, to: Date): Promise<Array<{ start: Date; end: Date }>> {
  if (!token) return [];
  try { return await calendarBusy(token, from, to); } catch (err) {
    logger.error({ err }, 'demo calendar: free/busy failed, using the demo hours alone');
    return [];
  }
}

/** Calls already booked (not 'lost') between two instants. */
async function bookedStarts(from: Date, to: Date, minutes: number, tx?: Sql): Promise<Array<{ start: Date; end: Date }>> {
  const sql = tx ?? db();
  if (!sql) return [];
  const rows = await sql<{ scheduled_at: Date }[]>`
    select scheduled_at from demo_requests
     where scheduled_at is not null and status <> 'lost'
       and scheduled_at >= ${new Date(from.getTime() - 4 * 3600_000)} and scheduled_at < ${to}`;
  return rows.map((r) => ({ start: new Date(r.scheduled_at), end: new Date(new Date(r.scheduled_at).getTime() + minutes * 60_000) }));
}

const IST_LABEL = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
});
const whenLabel = (d: Date) => `${IST_LABEL.format(d)} IST`;

export const PRACTICE_SIZES = { solo: 'Just me', small: '2-5 people', large: '6 or more' } as const;
export type PracticeSize = keyof typeof PRACTICE_SIZES;

export interface BookInput {
  start: string;
  verifyToken: string;
  name: string;
  email: string;
  city?: string;
  practiceSize?: PracticeSize;
  isAdvocate?: boolean;
  purpose: string;
  /** Where the booker first came from (came-from.md, admin-analytics.md). */
  cameFrom?: CameFrom;
}

function details(b: BookInput, phone: string): string[] {
  return [
    `Name: ${b.name}`,
    `WhatsApp: ${phone}`,
    `Email: ${b.email}`,
    ...(b.city ? [`City: ${b.city}`] : []),
    ...(b.practiceSize ? [`Practice: ${PRACTICE_SIZES[b.practiceSize]}`] : []),
    ...(b.isAdvocate !== undefined ? [`Enrolled advocate: ${b.isAdvocate ? 'yes' : 'no'}`] : []),
    '',
    `Purpose of the call: ${b.purpose}`,
  ];
}

function eventDescription(minutes: number, b: BookInput, phone: string): string {
  return [
    ...details(b, phone),
    '',
    `A ${minutes}-minute guided walkthrough of DifAi.`,
    '',
    'Booked on difai.in',
  ].join('\n');
}

const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (t: string) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** A calendar file for the booked call (opens in Google / Apple / Outlook). */
export function demoIcs(e: { uid: string; start: Date; end: Date; summary: string; description: string; url?: string | null }): string {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DifAi//Demo booking//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${e.uid}@difai.in`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(e.start)}`,
    `DTEND:${icsDate(e.end)}`,
    `SUMMARY:${icsText(e.summary)}`,
    `DESCRIPTION:${icsText(e.description)}`,
    ...(e.url ? [`URL:${e.url}`, `LOCATION:${icsText(e.url)}`] : []),
    'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:DifAi demo call', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n');
}

const VERIFY_PURPOSE = 'demo-phone';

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

  /** For the public page. The form works with or without Google Calendar. */
  async publicStatus(): Promise<{ enabled: boolean; minutes: number; meet: boolean }> {
    const s = await load();
    return { enabled: !!db(), minutes: s.minutes ?? DEFAULT_MINUTES, meet: calendarConfigured() && !!s.refreshToken };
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

  /** Free times for the next HORIZON_DAYS, grouped by IST date. Cached 60 s. */
  async slots(): Promise<SlotsResponse> {
    if (slotCache && Date.now() - slotCache.at < 60_000) return slotCache.value;
    const s = await load();
    const minutes = s.minutes ?? DEFAULT_MINUTES;
    const cands = candidateSlots(s.hours ?? DEFAULT_HOURS, minutes, new Date());
    let booked: Array<{ start: Date; end: Date }> = [];
    let busy: Array<{ start: Date; end: Date }> = [];
    const now = new Date();
    const from = cands[0]?.start ?? now;
    const to = cands.length ? new Date(cands[cands.length - 1]!.start.getTime() + minutes * 60_000) : now;
    // Capacity depends on the time: one booking per staff member working then (sales-team/demo.ts).
    // Nobody working at a time (or no staff): the owner takes it, one booking, and their calendar counts.
    const plan = db() ? await slotPlanner(from, to) : { staff: 0, capacityAt: () => 1, ownerAt: () => true };
    const ownerSlot = (c: { start: Date }) => plan.ownerAt(c.start, new Date(c.start.getTime() + minutes * 60_000));
    if (cands.length) {
      // The owner's calendar counts only for the times the owner takes.
      [booked, busy] = await Promise.all([bookedStarts(from, to, minutes), cands.some(ownerSlot) ? googleBusy(await googleToken(s), from, to) : []]);
    }
    const byDate = new Map<string, string[]>();
    for (const c of cands) {
      const end = new Date(c.start.getTime() + minutes * 60_000);
      if ((ownerSlot(c) && overlaps(c.start, end, busy)) || overlapCount(c.start, end, booked) >= plan.capacityAt(c.start, end)) continue;
      byDate.set(c.date, [...(byDate.get(c.date) ?? []), c.start.toISOString()]);
    }
    const value: SlotsResponse = { minutes, timeZone: 'Asia/Kolkata', days: [...byDate].map(([date, slots]) => ({ date, slots })) };
    slotCache = { at: Date.now(), value };
    return value;
  },

  /** Step 1 of "Verify your number": a code on WhatsApp (and by email when given). */
  async startVerify(input: { phone: string; email?: string; ip: string | null }) {
    return phoneOtpService.start({ phone: input.phone, email: input.email ?? null, ip: input.ip, demo: true });
  },

  /** Step 2: the code -> a 30-minute pass for booking with this number. */
  async checkVerify(input: { challengeId: string; code: string }): Promise<{ verifyToken: string; phone: string; phoneVerified: boolean }> {
    const r = await phoneOtpService.verifyDemo(input);
    const verifyToken = jwt.sign({ purpose: VERIFY_PURPOSE, phone: r.phone, wa: r.phoneVerified }, env.JWT_SECRET, { expiresIn: '30m' });
    return { verifyToken, ...r };
  },

  async book(input: BookInput, meta: { ipAddress?: string | null; userAgent?: string | null }) {
    let phone: string;
    let phoneVerified: boolean;
    try {
      const c = jwt.verify(input.verifyToken, env.JWT_SECRET) as { purpose?: string; phone?: string; wa?: boolean };
      if (c.purpose !== VERIFY_PURPOSE || !c.phone) throw new Error('bad token');
      phone = c.phone; phoneVerified = !!c.wa;
    } catch {
      throw new UnauthorizedError('Please verify your number again.', { code: 'demo_verify_expired' });
    }
    const s = await load();
    const minutes = s.minutes ?? DEFAULT_MINUTES;
    const start = new Date(input.start);
    if (Number.isNaN(start.getTime())) throw new BadRequestError('Choose a time.');
    const isSlot = candidateSlots(s.hours ?? DEFAULT_HOURS, minutes, new Date()).some((c) => c.start.getTime() === start.getTime());
    if (!isSlot) throw new ConflictError('That time is no longer available. Pick another one.', { code: 'slot_gone' });
    const end = new Date(start.getTime() + minutes * 60_000);
    const sql = db();
    if (!sql) throw new Error('Demo booking needs the database.');
    const gone = () => {
      slotCache = null;
      return new ConflictError('That time was just taken. Pick another one.', { code: 'slot_gone' });
    };
    const token = await googleToken(s);
    // The owner's calendar counts only when the owner takes this time (no staff working then).
    const { owner: ownerTakesIt } = await slotCapacity(undefined, { start, end });
    if (ownerTakesIt && overlaps(start, end, await googleBusy(token, start, end))) throw gone();
    const summary = `DifAi demo (${input.name})`;
    const description = eventDescription(minutes, input, phone);
    const when = whenLabel(start);

    // Count and save under one lock: two bookings can't both take the last place at a time.
    const saved = await sql.begin(async (txx) => {
      const tx = txx as unknown as Sql;
      await tx`select pg_advisory_xact_lock(hashtext('demo_booking:slots'))`;
      const { capacity } = await slotCapacity(tx, { start, end });
      if (overlapCount(start, end, await bookedStarts(start, end, minutes, tx)) >= capacity) throw gone();
      const [row] = await tx<{ id: string }[]>`
        insert into demo_requests (
          ip_address, user_agent, name, email, phone, preferred_time, message, demo_type,
          scheduled_at, city, practice_size, is_advocate, phone_verified, came_from
        ) values (
          ${meta.ipAddress ?? null}::inet, ${meta.userAgent ?? null}, ${input.name}, ${input.email.toLowerCase()}, ${phone},
          ${when.slice(0, 120)}, ${input.purpose.slice(0, 2000)}, 'schedule',
          ${start}, ${input.city ?? null}, ${input.practiceSize ? PRACTICE_SIZES[input.practiceSize] : null}, ${input.isAdvocate ?? null},
          ${phoneVerified}, ${input.cameFrom ? tx.json(input.cameFrom as never) : null}
        ) returning id`;
      return row!;
    }) as { id: string };
    slotCache = null;
    logger.info({ demoRequestId: saved.id, demoType: 'schedule' }, 'demo request captured');

    let meetUrl: string | null = null;
    if (token) {
      try {
        const ev = await calendarInsertEvent(token, { start, end, summary, description, guest: { email: input.email, name: input.name }, requestId: saved.id });
        meetUrl = ev.meetUrl;
        if (meetUrl) await sql`update demo_requests set meet_url = ${meetUrl} where id = ${saved.id}::uuid`;
      } catch (err) {
        logger.error({ err, demoRequestId: saved.id }, 'demo booked but not added to Google Calendar');
      }
    }
    // The lead moves to Demo booked (sales-pipeline.md) and a free rep gets the meeting (sales-team.md).
    void afterDemoBooked(saved.id, { start, minutes, meetUrl });

    const ics = (forOwner: boolean) => ({
      filename: 'difai-demo.ics',
      contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
      content: Buffer.from(demoIcs({
        uid: saved.id, start, end, url: meetUrl,
        summary: forOwner ? summary : 'DifAi demo call',
        description: forOwner ? description : `Your ${minutes}-minute DifAi demo.${meetUrl ? `\nJoin: ${meetUrl}` : '\nWe will call you on WhatsApp at this time.'}`,
      }), 'utf8'),
    });
    // Google already emails its own invite when the event went on the calendar.
    if (!meetUrl) {
      void emailService.send({
        to: input.email,
        subject: `Your DifAi demo: ${when}`,
        body: [
          `Hi ${input.name},`,
          '',
          `Your DifAi demo call is booked for ${when} (${minutes} minutes).`,
          `We will call you on WhatsApp at ${phone}.`,
          '',
          'The attached calendar file adds it to your calendar.',
          'Need another time? Just reply to this email.',
          '',
          'Team DifAi',
        ].join('\n'),
        attachments: [ics(false)],
      }).catch((err: unknown) => logger.warn({ err }, 'demo confirmation email not sent'));
    }
    const owner = env.DEMO_NOTIFY_EMAIL || env.SMTP_USER;
    if (owner) {
      void emailService.send({
        to: owner,
        replyTo: input.email,
        subject: `New DifAi demo booked: ${input.name}, ${when}`,
        body: [`A demo call was booked on difai.in for ${when}.`, '', ...details(input, phone), ...(meetUrl ? ['', `Meet: ${meetUrl}`] : []),
          ...(phoneVerified ? [] : ['', 'Note: verified by the email code (WhatsApp code not used).'])].join('\n'),
        ...(meetUrl ? {} : { attachments: [ics(true)] }),
      }).catch((err: unknown) => logger.warn({ err }, 'demo owner email not sent'));
    }
    return { start: start.toISOString(), end: end.toISOString(), minutes, meetUrl, when };
  },
};
