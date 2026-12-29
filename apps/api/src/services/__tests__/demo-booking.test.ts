import { beforeEach, describe, expect, it, vi } from 'vitest';

// Owner 2026-12-27: the demo booking page should look like DifAi. Free times
// = demo hours minus the owner's Google Calendar; booking adds the event.

const h = vi.hoisted(() => ({
  stored: null as Record<string, unknown> | null,
  busy: [] as Array<{ start: Date; end: Date }>,
  inserted: [] as Array<Record<string, unknown>>,
  requests: [] as Array<Record<string, unknown>>,
  booked: [] as Array<{ scheduled_at: Date }>,
  mails: [] as Array<Record<string, unknown>>,
  connected: true,
}));

vi.mock('../../db/client', () => {
  const sql = (strings: TemplateStringsArray, ...vals: unknown[]) => {
    const q = strings.join('?');
    if (q.includes('select value')) return Promise.resolve(h.stored ? [{ value: h.stored }] : []);
    if (q.includes('select scheduled_at')) return Promise.resolve(h.booked);
    if (q.includes('insert into platform_settings')) { h.stored = vals[1] as Record<string, unknown>; return Promise.resolve([]); }
    if (q.includes('insert into demo_requests')) {
      // The booking saves its row itself, inside the slot lock (sales-team.md).
      const [, , name, email, phone, preferredTime, message, scheduledAt, city, practiceSize, isAdvocate, phoneVerified] = vals;
      h.requests.push({ name, email, phone, preferredTime, message, demoType: q.includes("'schedule'") ? 'schedule' : null, scheduledAt, city, practiceSize, isAdvocate, phoneVerified });
      return Promise.resolve([{ id: 'req-1' }]);
    }
    return Promise.resolve([]);
  };
  (sql as unknown as { json: (v: unknown) => unknown }).json = (v: unknown) => v;
  (sql as unknown as { begin: (fn: (tx: unknown) => unknown) => unknown }).begin = async (fn: (tx: unknown) => unknown) => fn(sql);
  return { db: () => sql };
});
vi.mock('../../lib/field-crypto', () => ({
  encryptField: (v: string | null) => (v ? `enc:${v}` : null),
  decryptField: (v: string | null) => (v ? v.replace(/^enc:/, '') : null),
}));
vi.mock('../../lib/google-calendar', () => ({
  GoogleCalendarError: class extends Error { reconnect = false; },
  calendarConfigured: () => h.connected,
  calendarAuthUrl: (s: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${s}`,
  exchangeCalendarCode: vi.fn(),
  calendarAccessToken: vi.fn(async () => 'access'),
  calendarBusy: vi.fn(async () => h.busy),
  calendarInsertEvent: vi.fn(async (_t: string, ev: Record<string, unknown>) => {
    h.inserted.push(ev);
    return { id: 'ev1', meetUrl: 'https://meet.google.com/abc-defg-hij', htmlLink: null };
  }),
}));
vi.mock('../email.service', () => ({
  emailService: { send: vi.fn(async (m: Record<string, unknown>) => { h.mails.push(m); return true; }) },
}));

import jwt from 'jsonwebtoken';
import { env } from '../../env';
import { candidateSlots, DEFAULT_HOURS, demoBookingService, demoIcs, validHours } from '../demo-booking.service';

const MON_9AM_IST = new Date('2026-12-28T03:30:00Z'); // Monday 28 Dec 2026, 09:00 IST

describe('candidateSlots', () => {
  it('cuts the demo hours into demo-length slots, in IST, with 3 hours notice', () => {
    const s = candidateSlots(DEFAULT_HOURS, 45, MON_9AM_IST, 1);
    // 10:00-13:00 -> 10:00 10:45 11:30 12:15 (13:00 too late): notice drops before 12:00
    // 14:00-19:00 -> 14:00 ... 18:00 (6 slots)
    expect(s.map((x) => x.start.toISOString())).toEqual([
      '2026-12-28T06:45:00.000Z', // 12:15 IST
      '2026-12-28T08:30:00.000Z', '2026-12-28T09:15:00.000Z', '2026-12-28T10:00:00.000Z',
      '2026-12-28T10:45:00.000Z', '2026-12-28T11:30:00.000Z', '2026-12-28T12:15:00.000Z',
    ]);
    expect(new Set(s.map((x) => x.date))).toEqual(new Set(['2026-12-28']));
  });
  it('skips closed days (Sunday by default)', () => {
    const sun = new Date('2027-01-03T00:00:00Z'); // Sunday 05:30 IST
    expect(candidateSlots(DEFAULT_HOURS, 45, sun, 1)).toEqual([]);
  });
  it('dates late-evening IST slots by the IST day, not UTC', () => {
    const late = { ...DEFAULT_HOURS, mon: [['05:00', '06:00']] as Array<[string, string]> };
    const s = candidateSlots(late, 60, new Date('2026-12-27T12:00:00Z'), 2);
    expect(s).toEqual([{ date: '2026-12-28', start: new Date('2026-12-27T23:30:00Z') }]);
  });
});

describe('validHours', () => {
  it('accepts HH:MM ranges and rejects bad ones', () => {
    expect(validHours(DEFAULT_HOURS)).toBe(true);
    expect(validHours({ ...DEFAULT_HOURS, mon: [['13:00', '10:00']] })).toBe(false);
    expect(validHours({ ...DEFAULT_HOURS, mon: [['9:00', '10:00']] })).toBe(false);
    const { sun: _drop, ...noSunday } = DEFAULT_HOURS;
    expect(validHours(noSunday)).toBe(false);
  });
});

describe('booking', () => {
  const pass = (wa = true) => jwt.sign({ purpose: 'demo-phone', phone: '+919876543210', wa }, env.JWT_SECRET, { expiresIn: '30m' });
  const meta = { ipAddress: null, userAgent: null };
  const who = (over: { start: string } & Record<string, unknown>) => ({
    verifyToken: pass(), name: 'Asha Rao', email: 'asha@example.in', city: 'Chennai',
    practiceSize: 'small' as const, isAdvocate: true,
    purpose: 'I want to draft bail applications faster and track my district court cases.',
    ...over,
  });
  beforeEach(async () => {
    h.stored = { refreshToken: 'enc:rt', email: 'cal@example.in', hours: DEFAULT_HOURS, minutes: 45 };
    h.busy = []; h.inserted = []; h.requests = []; h.booked = []; h.mails = []; h.connected = true;
    (env as { DEMO_NOTIFY_EMAIL: string }).DEMO_NOTIFY_EMAIL = 'owner@example.in';
    vi.useFakeTimers({ now: MON_9AM_IST, toFake: ['Date'] });
    await demoBookingService.updateSettings({ hours: DEFAULT_HOURS, minutes: 45 }, '00000000-0000-0000-0000-000000000001'); // clears the slot cache
  });

  it('works without Google Calendar: free times are the demo hours minus calls already booked', async () => {
    h.connected = false;
    h.booked = [{ scheduled_at: new Date('2026-12-28T09:15:00Z') }];
    expect(await demoBookingService.publicStatus()).toEqual({ enabled: true, minutes: 45, meet: false });
    const monday = (await demoBookingService.slots()).days.find((d) => d.date === '2026-12-28')!.slots;
    expect(monday).not.toContain('2026-12-28T09:15:00.000Z');
    expect(monday).toContain('2026-12-28T10:00:00.000Z');

    h.booked = [];
    const r = await demoBookingService.book(who({ start: '2026-12-28T10:00:00.000Z' }), meta);
    expect(r).toMatchObject({ end: '2026-12-28T10:45:00.000Z', meetUrl: null });
    expect(h.inserted).toEqual([]);
    expect(h.requests[0]).toMatchObject({
      demoType: 'schedule', phone: '+919876543210', city: 'Chennai', practiceSize: '2-5 people', isAdvocate: true, phoneVerified: true,
      scheduledAt: new Date('2026-12-28T10:00:00.000Z'),
    });
    await vi.waitFor(() => expect(h.mails).toHaveLength(2));
    const [visitor, owner] = h.mails as Array<{ to: string; subject: string; body: string; attachments?: Array<{ filename: string }> }>;
    expect(visitor!.to).toBe('asha@example.in');
    expect(visitor!.body).toContain('We will call you on WhatsApp at +919876543210');
    expect(visitor!.attachments?.[0]?.filename).toBe('difai-demo.ics');
    expect(owner!.subject).toMatch(/^New DifAi demo booked: Asha Rao/);
    expect(owner!.body).toContain('Purpose of the call: I want to draft');
  });

  it('with Google Calendar: hides busy times and books with a Meet link', async () => {
    h.busy = [{ start: new Date('2026-12-28T08:00:00Z'), end: new Date('2026-12-28T09:00:00Z') }]; // 13:30-14:30 IST
    expect((await demoBookingService.publicStatus()).meet).toBe(true);
    const monday = (await demoBookingService.slots()).days.find((d) => d.date === '2026-12-28')!.slots;
    expect(monday).not.toContain('2026-12-28T08:30:00.000Z');
    expect(monday).toContain('2026-12-28T09:15:00.000Z');

    h.busy = [];
    const r = await demoBookingService.book(who({ start: '2026-12-28T09:15:00.000Z' }), meta);
    expect(r).toMatchObject({ minutes: 45, meetUrl: 'https://meet.google.com/abc-defg-hij' });
    expect(h.inserted[0]).toMatchObject({ summary: 'DifAi demo (Asha Rao)', guest: { email: 'asha@example.in', name: 'Asha Rao' } });
    expect(String(h.inserted[0]!.description)).toContain('City: Chennai');
    expect(String(h.requests[0]!.preferredTime)).toMatch(/28 Dec,? 2026.*2:45 pm IST/i);
    await vi.waitFor(() => expect(h.mails).toHaveLength(1)); // Google sends the visitor's invite; owner still told
    expect((h.mails[0] as { body: string }).body).toContain('Meet: https://meet.google.com/abc-defg-hij');
  });

  it('refuses without a number pass, outside the hours, or a taken time', async () => {
    await expect(demoBookingService.book(who({ start: '2026-12-28T09:15:00.000Z', verifyToken: 'nope-nope-nope' }), meta)).rejects.toMatchObject({ status: 401 });
    await expect(demoBookingService.book(who({ start: '2026-12-28T07:00:00.000Z' }), meta)).rejects.toMatchObject({ status: 409 });
    h.booked = [{ scheduled_at: new Date('2026-12-28T09:15:00Z') }];
    await expect(demoBookingService.book(who({ start: '2026-12-28T09:15:00.000Z' }), meta)).rejects.toMatchObject({ status: 409 });
    h.booked = [];
    h.busy = [{ start: new Date('2026-12-28T09:00:00Z'), end: new Date('2026-12-28T09:30:00Z') }];
    await expect(demoBookingService.book(who({ start: '2026-12-28T09:15:00.000Z' }), meta)).rejects.toMatchObject({ status: 409 });
    expect(h.inserted).toEqual([]);
    expect(h.requests).toEqual([]);
  });
});

describe('demoIcs', () => {
  it('writes a calendar file with UTC times and escaped text', () => {
    const ics = demoIcs({ uid: 'x1', start: new Date('2026-12-28T09:15:00Z'), end: new Date('2026-12-28T10:00:00Z'), summary: 'DifAi demo (A, B)', description: 'line 1\nline; 2' });
    expect(ics).toContain('DTSTART:20261228T091500Z');
    expect(ics).toContain('DTEND:20261228T100000Z');
    expect(ics).toContain('SUMMARY:DifAi demo (A\\, B)');
    expect(ics).toContain('DESCRIPTION:line 1\\nline\\; 2');
    expect(ics.split('\r\n')[0]).toBe('BEGIN:VCALENDAR');
  });
});
