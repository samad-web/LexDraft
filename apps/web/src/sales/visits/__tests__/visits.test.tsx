/** Visits on /sales (sales-team.md, Phase 2): which meeting buttons show when,
 *  the state lines, "Waiting for WhatsApp approval", the location note and
 *  the help when location is blocked, "Introduce yourself", and the
 *  managers' "Visits without check-in". The API is mocked (no network). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { SalesMissed, SalesVisitMessages } from '@lexdraft/types';
import { lead, me, meeting } from '../../__tests__/fixtures';

const h = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ui: { showToast: () => undefined },
  auth: { user: null as Record<string, unknown> | null },
}));
vi.mock('@/lib/api', () => ({ api: h.api, apiClient: { defaults: { baseURL: '' } } }));
vi.mock('@/store/ui', () => {
  const useUIStore = (sel: (s: typeof h.ui) => unknown) => sel(h.ui);
  useUIStore.getState = () => h.ui;
  return { useUIStore };
});
vi.mock('@/store/auth', () => {
  const useAuthStore = (sel: (s: typeof h.auth) => unknown) => sel(h.auth);
  useAuthStore.getState = () => h.auth;
  return { useAuthStore };
});
vi.mock('@/components/Modal', () => ({
  Modal: ({ title, description, children, footer }: { title: string; description?: string; children: ReactNode; footer?: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2>{description && <p>{description}</p>}{children}{footer}</div>
  ),
}));

import { GeoHelp, IntroduceButton, MeetingActions } from '../MeetingActions';
import { geoHelp, geoProblem, LOCATION_NOTE, messageText, readLocation, runVisitAction, showIntroduce, templateReady, visitButtons, visitStateLines } from '../logic';
import { MissedLists } from '../../views/MissedView';
import { MeetingList } from '../../views/MeetingsView';

const render = (ui: ReactNode) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>,
);

// The fixture meeting: a 30-minute VISIT at 2026-12-30 05:30 UTC (11:00 am IST), Priya's (u-rep).
const START = Date.parse('2026-12-30T05:30:00Z');
const at = (minutesFromStart: number) => new Date(START + minutesFromStart * 60_000);
const all = (en: boolean, ta: boolean): SalesVisitMessages['ready'] => ({
  visit_confirmed: { en, ta }, meeting_reminder: { en, ta }, visit_on_my_way: { en, ta }, rep_changed: { en, ta },
});
const READY: SalesVisitMessages = { sendMode: 'live', ready: all(true, true) };
const WAITING: SalesVisitMessages = { sendMode: 'live', ready: all(false, false) };
const TAMIL_ONLY: SalesVisitMessages = { sendMode: 'simulated', ready: all(false, true) };

describe('which buttons show when', () => {
  it('a booked visit, the day before: only Send confirmation', () => {
    expect(visitButtons(meeting(), me(), at(-24 * 60))).toEqual({ confirm: true, remind: false, onMyWay: false, checkIn: false, checkOut: false });
  });
  it('3 hours before: On my way; 2 hours before: Check in; 20 minutes before: Send reminder ("in about 15 minutes")', () => {
    expect(visitButtons(meeting(), me(), at(-181))).toMatchObject({ onMyWay: false, checkIn: false, remind: false });
    expect(visitButtons(meeting(), me(), at(-180))).toMatchObject({ onMyWay: true, checkIn: false, remind: false });
    expect(visitButtons(meeting(), me(), at(-120))).toMatchObject({ onMyWay: true, checkIn: true, remind: false });
    expect(visitButtons(meeting(), me(), at(-60))).toMatchObject({ onMyWay: true, checkIn: true, remind: false, confirm: true });
    expect(visitButtons(meeting(), me(), at(-21))).toMatchObject({ remind: false });
    expect(visitButtons(meeting(), me(), at(-20))).toMatchObject({ onMyWay: true, checkIn: true, remind: true, confirm: true });
  });
  it('after the start: no confirmation; the reminder until 5 minutes after; Check in until 4 hours after the end', () => {
    expect(visitButtons(meeting(), me(), at(5))).toMatchObject({ confirm: false, remind: true, checkIn: true });
    expect(visitButtons(meeting(), me(), at(6))).toMatchObject({ remind: false, checkIn: true });
    expect(visitButtons(meeting(), me(), at(30 + 240))).toMatchObject({ checkIn: true, remind: false, onMyWay: false });
    expect(visitButtons(meeting(), me(), at(30 + 241))).toMatchObject({ checkIn: false });
  });
  it('checked in: Check out instead of Check in, On my way, the reminder and the confirmation; checked out: nothing', () => {
    const inside = meeting({ checkIn: { at: at(-12).toISOString(), lat: 13, lng: 80, accuracyM: 12, distanceM: 120 } });
    expect(visitButtons(inside, me(), at(-10))).toEqual({ confirm: false, remind: false, onMyWay: false, checkIn: false, checkOut: true });
    expect(visitButtons(inside, me(), at(10))).toMatchObject({ checkIn: false, onMyWay: false, checkOut: true });
    expect(visitButtons({ ...inside, checkOutAt: at(40).toISOString() }, me(), at(45))).toMatchObject({ checkOut: false });
    // The form was filled (HELD) before checking out: Check out still shows.
    expect(visitButtons({ ...inside, status: 'HELD' }, me(), at(45))).toMatchObject({ checkOut: true, remind: false });
  });
  it('video and phone calls get only the reminder: the confirmation says someone will come to their office', () => {
    for (const mode of ['VIDEO', 'PHONE'] as const) {
      expect(visitButtons(meeting({ mode }), me(), at(-24 * 60))).toEqual({ confirm: false, remind: false, onMyWay: false, checkIn: false, checkOut: false });
      expect(visitButtons(meeting({ mode }), me(), at(-10))).toEqual({ confirm: false, remind: true, onMyWay: false, checkIn: false, checkOut: false });
    }
  });
  it("a manager may send and say On my way on someone's visit, but only the person going checks in", () => {
    const mgr = me('manager', { id: 'u-mgr', name: 'Meena' });
    expect(visitButtons(meeting(), mgr, at(-10))).toMatchObject({ confirm: true, remind: true, onMyWay: true, checkIn: false });
    expect(visitButtons(meeting({ assignedToId: 'u-rep2' }), me(), at(-10))).toEqual({ confirm: false, remind: false, onMyWay: false, checkIn: false, checkOut: false });
  });
  it('closed meetings show none', () => {
    for (const status of ['CANCELLED', 'NO_SHOW', 'RESCHEDULED', 'HELD'] as const) {
      expect(Object.values(visitButtons(meeting({ status }), me(), at(-30))).some(Boolean)).toBe(false);
    }
  });
});

describe('state lines', () => {
  const checkedIn = (distanceM: number | null) => ({ at: '2026-12-30T05:28:00Z', lat: 13, lng: 80, accuracyM: null, distanceM });
  it('on the way, checked in with the distance, checked out (India time)', () => {
    expect(visitStateLines(meeting({ onWayAt: '2026-12-30T05:10:00Z' }))).toEqual([{ text: 'On the way since 10:40 am' }]);
    const m = meeting({ onWayAt: '2026-12-30T05:10:00Z', checkIn: checkedIn(120), checkOutAt: '2026-12-30T06:20:00Z' });
    expect(visitStateLines(m)).toEqual([{ text: 'Checked in 10:58 am · 120 m from the map pin', far: false }, { text: 'Checked out 11:50 am' }]);
    expect(visitStateLines(meeting({ checkIn: checkedIn(1000) }))).toEqual([{ text: 'Checked in 10:58 am · 1 km from the map pin', far: false }]);
    expect(visitStateLines(meeting({ checkIn: checkedIn(null) }))).toEqual([{ text: 'Checked in 10:58 am · no map pin to compare', far: false }]);
  });
  it('over 1 km from the pin is a warning, plainly worded', () => {
    expect(visitStateLines(meeting({ checkIn: checkedIn(3240) }))).toEqual([{ text: 'Checked in 10:58 am · 3.2 km from the map pin, far from the meeting place', far: true }]);
    const html = render(<MeetingActions meeting={meeting({ checkIn: checkedIn(67_000) })} me={me('manager', { id: 'u-mgr', name: 'Meena' })} now={at(10)} messages={READY} />);
    expect(html).toMatch(/<li data-far="true">.*Checked in 10:58 am · 67 km from the map pin, far from the meeting place<\/li>/);
    const near = render(<MeetingActions meeting={meeting({ checkIn: checkedIn(31) })} me={me()} now={at(10)} messages={READY} />);
    expect(near).toContain('<li>Checked in 10:58 am · 31 m from the map pin</li>');
  });
  it('the component shows them', () => {
    const html = render(<MeetingActions meeting={meeting({ checkIn: { at: '2026-12-30T05:28:00Z', lat: 13, lng: 80, accuracyM: 10, distanceM: 120 } })} me={me()} now={at(10)} messages={READY} />);
    expect(html).toContain('Checked in 10:58 am · 120 m from the map pin');
    expect(html).toContain('>Check out<');
    expect(html).not.toContain('>Check in<');
  });
});

describe('the buttons on screen', () => {
  it('15 minutes before a visit: Check in, On my way, Send reminder, Send confirmation', () => {
    const html = render(<MeetingActions meeting={meeting()} me={me()} now={at(-15)} messages={READY} />);
    for (const label of ['Check in', 'On my way', 'Send reminder', 'Send confirmation']) expect(html).toContain(`>${label}<`);
    expect(html).not.toContain('Waiting for WhatsApp approval');
  });
  it('not approved (live or simulated): the message buttons say "Waiting for WhatsApp approval" and are disabled', () => {
    const html = render(<MeetingActions meeting={meeting()} me={me()} now={at(-15)} messages={WAITING} />);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send reminder: Waiting for WhatsApp approval"/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send confirmation: Waiting for WhatsApp approval"/);
    // Check in and On my way still work (On my way can skip the message).
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Check in</);
    const sim = render(<MeetingActions meeting={meeting()} me={me()} now={at(-15)} messages={{ sendMode: 'simulated', ready: all(false, false) }} />);
    expect(sim).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Send reminder: Waiting for WhatsApp approval"/);
  });
  it('per lead language: only the Tamil copy approved is ready for a Tamil lead, waiting for everyone else', () => {
    const ta = render(<MeetingActions meeting={meeting({ leadLanguage: 'ta' })} me={me()} now={at(-15)} messages={TAMIL_ONLY} />);
    expect(ta).not.toContain('Waiting for WhatsApp approval');
    const en = render(<MeetingActions meeting={meeting({ leadLanguage: 'en' })} me={me()} now={at(-15)} messages={TAMIL_ONLY} />);
    expect(en).toMatch(/aria-label="Send reminder: Waiting for WhatsApp approval"/);
    // A Tamil lead falls back to the English copy, as the server does.
    expect(templateReady({ sendMode: 'live', ready: all(true, false) }, 'meeting_reminder', 'ta')).toBe(true);
    expect(templateReady({ sendMode: 'live', ready: all(false, true) }, 'meeting_reminder', null)).toBe(false);
    expect(templateReady(undefined, 'meeting_reminder', 'en')).toBe(true);
  });
  it('checked out, before the end, form not saved (server: outcomeMissing): "Fill the meeting form" on the card, no pre-meeting buttons', () => {
    const out = meeting({
      checkIn: { at: at(-25).toISOString(), lat: 13, lng: 80, accuracyM: 10, distanceM: 31 }, checkOutAt: at(-2).toISOString(), outcomeMissing: true,
      startsAt: new Date(Date.now() - 10 * 60_000).toISOString(), durationMin: 60,
    });
    const html = render(<MeetingList meetings={[out]} me={me()} onOutcome={() => undefined} />);
    expect(html).toContain('>Fill the meeting form<');
    for (const label of ['Send reminder', 'Send confirmation', 'On my way', 'Check in']) expect(html).not.toContain(`>${label}<`);
  });
  it('nothing to do: renders nothing', () => {
    expect(render(<MeetingActions meeting={meeting({ status: 'CANCELLED' })} me={me()} now={at(-60)} messages={READY} />)).toBe('');
  });
});

describe('location', () => {
  it('the note says it is saved once and not tracked', () => {
    expect(LOCATION_NOTE).toBe('Your location is saved once, for this visit only. It is not tracked.');
  });
  it('blocked: explains how to allow it on Android Chrome and iPhone Safari', () => {
    const help = geoHelp('denied');
    expect(help.title).toMatch(/blocked/);
    const text = help.steps.join(' ');
    expect(text).toMatch(/Android \(Chrome\).*Permissions.*Location.*Allow/);
    expect(text).toMatch(/iPhone \(Safari\).*Settings.*Safari.*Location/);
    const html = render(<GeoHelp problem="denied" />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Android (Chrome)');
    expect(html).toContain('iPhone (Safari)');
    expect(geoHelp('unavailable').steps.join(' ')).toMatch(/Turn on Location/);
    expect(geoHelp('unsupported').title).toMatch(/cannot share your location/);
  });
  it('maps the browser error codes', () => {
    expect(geoProblem({ code: 1 })).toBe('denied');
    expect(geoProblem({ code: 2 })).toBe('unavailable');
    expect(geoProblem({ code: 3 })).toBe('timeout');
  });
  it('reads the location once (never watches); denied and missing geolocation come back as problems', async () => {
    const ok = { getCurrentPosition: vi.fn((yes: PositionCallback) => yes({ coords: { latitude: 13.08, longitude: 80.27, accuracy: 14.6 } } as GeolocationPosition)), watchPosition: vi.fn() };
    await expect(readLocation(ok as unknown as Geolocation)).resolves.toEqual({ lat: 13.08, lng: 80.27, accuracyM: 15 });
    expect(ok.watchPosition).not.toHaveBeenCalled();
    const denied = { getCurrentPosition: (_y: PositionCallback, no: PositionErrorCallback) => no({ code: 1, message: 'User denied Geolocation' } as GeolocationPositionError) };
    await expect(readLocation(denied as unknown as Geolocation)).rejects.toMatchObject({ problem: 'denied' });
    await expect(readLocation(undefined)).rejects.toMatchObject({ problem: 'unsupported' });
  });
});

describe('messages and Introduce yourself', () => {
  it('says plainly what happened to the message', () => {
    expect(messageText({ sent: true, reason: null, templateKey: 'visit_confirmed' }, 'Confirmation')).toEqual({ ok: true, text: 'Confirmation sent on WhatsApp.' });
    expect(messageText({ sent: false, reason: 'simulated', templateKey: 'x' }, 'Reminder')!.text).toMatch(/Test mode is on/);
    expect(messageText({ sent: false, reason: 'template_not_approved', templateKey: 'x' }, 'Reminder')).toEqual({ ok: false, text: 'Not sent: waiting for WhatsApp approval.' });
    expect(messageText({ sent: false, reason: 'opted_out', templateKey: null }, 'Reminder')!.text).toMatch(/said STOP/);
    expect(messageText({ sent: false, reason: 'already_sent', templateKey: null }, 'On my way')).toEqual({ ok: false, text: 'Not sent again: it went to them a few minutes ago.' });
    expect(messageText(null, 'x')).toBeNull();
  });
  it('refreshes the meeting after a button call, also when it fails', async () => {
    const refresh = vi.fn();
    const onError = vi.fn();
    await expect(runVisitAction(async () => 'ok', { refresh, onError })).resolves.toBe('ok');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    const boom = new Error('409');
    await expect(runVisitAction(async () => { throw boom; }, { refresh, onError })).resolves.toBeNull();
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(onError).toHaveBeenCalledWith(boom);
  });
  it('shows for the new person on the deal, within 3 days, when someone else had it before', () => {
    const now = new Date('2026-12-30T06:00:00Z');
    const handed = lead({
      acceptedAt: '2026-12-29T05:03:00Z',
      assignments: [
        { id: 'a2', fromName: 'Karthik', toName: 'Priya', byName: 'Meena', reason: 'manual', note: null, createdAt: '2026-12-29T05:00:00Z' },
        { id: 'a1', fromName: null, toName: 'Karthik', byName: 'Meena', reason: 'manual', note: null, createdAt: '2026-12-20T05:00:00Z' },
      ],
    });
    expect(showIntroduce(handed, me(), now)).toBe(true);
    expect(render(<IntroduceButton lead={handed} me={me()} now={now} messages={READY} />)).toContain('>Introduce yourself<');
    expect(render(<IntroduceButton lead={handed} me={me()} now={now} messages={WAITING} />)).toContain('Waiting for WhatsApp approval');
    // Too long ago, not theirs, or nobody before them.
    expect(showIntroduce(handed, me(), new Date('2027-01-02T06:00:00Z'))).toBe(false);
    expect(showIntroduce(handed, me('manager', { id: 'u-mgr', name: 'Meena' }), now)).toBe(false);
    expect(showIntroduce(lead({ assignments: [{ id: 'a1', fromName: null, toName: 'Priya', byName: null, reason: 'demo_booking', note: null, createdAt: '2026-12-29T05:00:00Z' }] }), me(), now)).toBe(false);
    expect(render(<IntroduceButton lead={lead()} me={me()} now={now} messages={READY} />)).toBe('');
  });
});

describe('missed: visits without check-in', () => {
  it('lists them for managers', () => {
    const missed: SalesMissed = {
      notAccepted: [], noOutcome: [], overdueTasks: [], unanswered: [], unassigned: [],
      noCheckIn: [meeting({ id: 'm9', leadName: 'Advocate Gopal', assignedToName: 'Karthik', startsAt: '2026-12-29T05:30:00Z' })],
    };
    const html = render(<MissedLists missed={missed} me={me('manager')} />);
    expect(html).toContain('Visits without check-in (1)');
    expect(html).toContain('Advocate Gopal');
    expect(html).toContain('Karthik');
    expect(render(<MissedLists missed={{ ...missed, noCheckIn: [] }} me={me('manager')} />)).toContain('Every visit in the last 7 days has a check-in.');
  });
});

describe('phone layout', () => {
  it('visit styles live under their heading, with 44 px tap targets and tokens only', () => {
    const css = readFileSync(resolve(__dirname, '../../sales-team.css'), 'utf8');
    const block = css.slice(css.indexOf('/* visits */'));
    expect(css.indexOf('/* visits */')).toBeGreaterThan(0);
    expect(block).toMatch(/\.sl-visit-btn[^{]*\{[^}]*min-height: 44px/);
    expect(block).toMatch(/\.sl-visit-dialog-actions > \.btn \{[^}]*min-height: 44px/);
    expect(block).toMatch(/\.sl-visit-btn[^{]*\{[^}]*min-width: 0/);
    expect(block).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    expect(block).not.toMatch(/width: \d{3,}px/);
  });
});
