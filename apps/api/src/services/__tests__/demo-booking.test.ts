import { beforeEach, describe, expect, it, vi } from 'vitest';

// Owner 2026-12-27: the demo booking page should look like DifAi. Free times
// = demo hours minus the owner's Google Calendar; booking adds the event.

const h = vi.hoisted(() => ({
  stored: null as Record<string, unknown> | null,
  busy: [] as Array<{ start: Date; end: Date }>,
  inserted: [] as Array<Record<string, unknown>>,
  requests: [] as Array<Record<string, unknown>>,
}));

vi.mock('../../db/client', () => {
  const sql = (strings: TemplateStringsArray, ...vals: unknown[]) => {
    const q = strings.join('?');
    if (q.includes('select value')) return Promise.resolve(h.stored ? [{ value: h.stored }] : []);
    if (q.includes('insert into platform_settings')) { h.stored = vals[1] as Record<string, unknown>; return Promise.resolve([]); }
    return Promise.resolve([]);
  };
  (sql as unknown as { json: (v: unknown) => unknown }).json = (v: unknown) => v;
  return { db: () => sql };
});
vi.mock('../../lib/field-crypto', () => ({
  encryptField: (v: string | null) => (v ? `enc:${v}` : null),
  decryptField: (v: string | null) => (v ? v.replace(/^enc:/, '') : null),
}));
vi.mock('../../lib/google-calendar', () => ({
  GoogleCalendarError: class extends Error { reconnect = false; },
  calendarConfigured: () => true,
  calendarAuthUrl: (s: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${s}`,
  exchangeCalendarCode: vi.fn(),
  calendarAccessToken: vi.fn(async () => 'access'),
  calendarBusy: vi.fn(async () => h.busy),
  calendarInsertEvent: vi.fn(async (_t: string, ev: Record<string, unknown>) => {
    h.inserted.push(ev);
    return { id: 'ev1', meetUrl: 'https://meet.google.com/abc-defg-hij', htmlLink: null };
  }),
}));
vi.mock('../demo-requests.service', () => ({
  demoRequestsService: { create: vi.fn(async (input: Record<string, unknown>) => { h.requests.push(input); return {}; }) },
}));

import { candidateSlots, DEFAULT_HOURS, demoBookingService, validHours } from '../demo-booking.service';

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
  beforeEach(() => {
    h.stored = { refreshToken: 'enc:rt', email: 'cal@example.in', hours: DEFAULT_HOURS, minutes: 45 };
    h.busy = []; h.inserted = []; h.requests = [];
    vi.useFakeTimers({ now: MON_9AM_IST, toFake: ['Date'] });
  });

  it('is off for visitors until a calendar is connected', async () => {
    h.stored = null;
    expect(await demoBookingService.publicStatus()).toEqual({ enabled: false, minutes: 45 });
    await expect(demoBookingService.slots()).rejects.toMatchObject({ status: 503 });
  });

  it('hides busy times and books a free one with a Meet link', async () => {
    h.busy = [{ start: new Date('2026-12-28T08:00:00Z'), end: new Date('2026-12-28T09:00:00Z') }]; // 13:30-14:30 IST
    await demoBookingService.updateSettings({ hours: DEFAULT_HOURS, minutes: 45 }, '00000000-0000-0000-0000-000000000001');
    const slots = await demoBookingService.slots();
    const monday = slots.days.find((d) => d.date === '2026-12-28')!.slots;
    expect(monday).not.toContain('2026-12-28T08:30:00.000Z'); // 14:00 overlaps
    expect(monday).toContain('2026-12-28T09:15:00.000Z');

    h.busy = [];
    const r = await demoBookingService.book(
      { start: '2026-12-28T09:15:00.000Z', name: 'Asha Rao', email: 'asha@example.in', phone: '+919876543210', firmName: 'Rao Chambers' },
      { ipAddress: null, userAgent: null },
    );
    expect(r).toMatchObject({ end: '2026-12-28T10:00:00.000Z', minutes: 45, meetUrl: 'https://meet.google.com/abc-defg-hij' });
    expect(h.inserted[0]).toMatchObject({ summary: 'DifAi demo (Asha Rao)', guest: { email: 'asha@example.in', name: 'Asha Rao' } });
    expect(String(h.inserted[0]!.description)).toContain('Firm or chambers: Rao Chambers');
    expect(h.requests[0]).toMatchObject({ demoType: 'schedule', email: 'asha@example.in' });
    expect(String(h.requests[0]!.preferredTime)).toMatch(/28 Dec,? 2026.*2:45 pm IST/i);
  });

  it('refuses a time outside the demo hours or already taken', async () => {
    const meta = { ipAddress: null, userAgent: null };
    const who = { name: 'A', email: 'a@example.in' };
    await expect(demoBookingService.book({ start: '2026-12-28T07:00:00.000Z', ...who }, meta)).rejects.toMatchObject({ status: 409 });
    h.busy = [{ start: new Date('2026-12-28T09:00:00Z'), end: new Date('2026-12-28T09:30:00Z') }];
    await expect(demoBookingService.book({ start: '2026-12-28T09:15:00.000Z', ...who }, meta)).rejects.toMatchObject({ status: 409 });
    expect(h.inserted).toEqual([]);
  });
});
