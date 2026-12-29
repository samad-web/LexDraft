/** Team calendar, working hours and time off (sales-team.md Phase 2): the
 *  week strip, where meetings sit in the week grid, the availability form's
 *  checks, the "Book anyway" flow and the lead's language.
 *  The API is mocked at the app's api helper (no network). */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesAvailability, SalesCalendar } from '@lexdraft/types';
import { me, meeting } from '../../__tests__/fixtures';

const h = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ui: { showToast: () => undefined, theme: 'light' },
  auth: { user: { id: 'u-rep' } as Record<string, unknown> | null, token: 'tok' as string | null },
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
  Modal: ({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) => (
    <div role="dialog" aria-label={title}><h2>{title}</h2>{children}{footer}</div>
  ),
}));

import { salesTeamKeys } from '../../api';
import { newLeadBody } from '../../components/AddLeadSheet';
import { AwayNotice, MeetingSheet, repAwayMessage, saveMeeting, type MeetingDraft } from '../../components/MeetingSheet';
import { dealGone, stillMine } from '../../components/AssignmentPopup';
import { handleSalesEvent } from '../../stream';
import { calendarKeys } from '../api';
import {
  AvailabilityEditor, TimeOffForm, hoursBody, hoursDraftProblem, rangeLabel, statusLine, timeOffDraftProblem, type HoursDraft,
} from '../AvailabilityEditor';
import { CalendarBody, MeetingDetailSheet, WeekStrip } from '../CalendarView';
import { LeadLanguageSelect } from '../LanguageSelect';
import { addDays, colourOf, gridHours, mondayOf, offBanner, placeWeek, weekLabel, weekStrip } from '../week';

const client = (seed: Array<[readonly unknown[], unknown]> = []) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return qc;
};
const render = (ui: ReactNode, qc = client()) =>
  renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={['/sales/calendar']}>{ui}</MemoryRouter></QueryClientProvider>);

beforeEach(() => { for (const f of Object.values(h.api)) f.mockReset(); });

// Wednesday 30 Dec 2026, 11:00 IST.
const NOW = new Date('2026-12-30T05:30:00Z');
const people: SalesCalendar['people'] = [
  { id: 'u-mgr', name: 'Meena', role: 'manager' }, { id: 'u-rep', name: 'Priya', role: 'rep' }, { id: 'u-rep2', name: 'Karthik', role: 'rep' },
];

describe('week strip', () => {
  it('Monday to Sunday in India time, today marked, a dot on days with meetings', () => {
    expect(mondayOf('2026-12-30')).toBe('2026-12-28');
    expect(mondayOf('2027-01-03')).toBe('2026-12-28'); // Sunday belongs to the week before
    expect(weekLabel('2026-12-28')).toBe('28 Dec – 3 Jan');
    expect(weekLabel('2027-01-04')).toBe('4–10 Jan');
    // 19:00 UTC on the 30th is already the 31st in India.
    const days = weekStrip('2026-12-30', [meeting({ startsAt: '2026-12-30T05:30:00Z' }), meeting({ id: 'm2', startsAt: '2026-12-30T19:00:00Z' })], NOW);
    expect(days.map((d) => d.dow)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(days.map((d) => d.date)).toEqual([28, 29, 30, 31, 1, 2, 3]);
    expect(days.find((d) => d.today)?.ymd).toBe('2026-12-30');
    expect(days.map((d) => d.meetings)).toEqual([0, 0, 1, 1, 0, 0, 0]);

    const html = render(<WeekStrip day="2026-12-30" meetings={[meeting()]} onDay={() => undefined} now={NOW} />);
    expect(html).toContain('aria-label="Wed 30 Dec, today, 1 meeting"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/data-on="true"/g)).toHaveLength(1);
  });
});

describe('week grid placement', () => {
  it('puts a meeting in its day column, sized by its time, and shares the width when they overlap', () => {
    const a = meeting({ id: 'a', startsAt: '2026-12-30T04:30:00Z', durationMin: 60 }); // Wed 10:00-11:00 IST
    const b = meeting({ id: 'b', startsAt: '2026-12-30T05:00:00Z', durationMin: 30 }); // Wed 10:30-11:00, overlaps a
    const c = meeting({ id: 'c', startsAt: '2026-12-30T06:30:00Z', durationMin: 30 }); // Wed 12:00, on its own
    const d = meeting({ id: 'd', startsAt: '2026-12-28T13:30:00Z', durationMin: 45 }); // Mon 19:00
    const range = gridHours([a, b, c, d]);
    expect(range).toEqual({ start: 9 * 60, end: 20 * 60 });
    const placed = placeWeek([a, b, c, d], '2026-12-28', range);
    const byId = Object.fromEntries(placed.map((p) => [p.meeting.id, p]));
    expect(byId.d).toMatchObject({ col: 0, lane: 0, lanes: 1 });
    expect(byId.a).toMatchObject({ col: 2, lane: 0, lanes: 2 });
    expect(byId.b).toMatchObject({ col: 2, lane: 1, lanes: 2 });
    expect(byId.c).toMatchObject({ col: 2, lane: 0, lanes: 1 });
    expect(byId.a!.top).toBeCloseTo((60 / 660) * 100);
    expect(byId.a!.height).toBeCloseTo((60 / 660) * 100);
    // An early meeting widens the hours shown.
    expect(gridHours([meeting({ startsAt: '2026-12-30T02:00:00Z' })]).start).toBe(7 * 60); // 07:30 IST
  });

  it('colours people by their place in the list; nobody gets the grey', () => {
    expect(colourOf(people, 'u-rep')).toBe(1);
    expect(colourOf(people, null)).toBe('none');
    expect(colourOf(people, 'someone-else')).toBe('none');
  });
});

describe('calendar view', () => {
  const cal = (over: Partial<SalesCalendar> = {}): SalesCalendar => ({
    from: '2026-12-28', to: '2027-01-03',
    meetings: [
      meeting({ id: 'm1', startsAt: '2026-12-30T05:30:00Z', assignedToId: 'u-rep', assignedToName: 'Priya' }),
      meeting({ id: 'm2', leadId: 'l2', leadName: 'Advocate Lakshmi', startsAt: '2026-12-31T08:30:00Z', assignedToId: 'u-rep2', assignedToName: 'Karthik' }),
      meeting({ id: 'm3', leadName: 'Cancelled One', startsAt: '2026-12-30T08:30:00Z', status: 'CANCELLED' }),
    ],
    timeOff: [{ id: 't1', userId: 'u-rep2', userName: 'Karthik', startsOn: '2026-12-30', endsOn: '2026-12-31', note: 'Leave', createdAt: '2026-12-20T00:00:00Z' }],
    people, ...over,
  });

  it('phone: the day agenda with the meeting rows, and a banner for time off', () => {
    const html = render(<CalendarBody cal={cal()} me={me('manager', { id: 'u-mgr' })} day="2026-12-30" onDay={() => undefined} who="all" onOutcome={() => undefined} now={NOW} />);
    expect(html).toContain('Karthik is off today');
    expect(html).toContain('href="/sales/leads/l1"');
    expect(html).not.toContain('Cancelled One');
    const own = render(<CalendarBody cal={cal()} me={me('rep', { id: 'u-rep2' })} day="2026-12-31" onDay={() => undefined} who="all" onOutcome={() => undefined} now={NOW} />);
    expect(own).toContain('You are off on this day');
    expect(offBanner(cal().timeOff[0]!, '2026-12-31', 'u-mgr', NOW)).toBe('Karthik is off on this day');
  });

  it('wide: blocks coloured by person with a legend; time off as chips, hatched for one person', () => {
    const html = render(<CalendarBody cal={cal()} me={me('manager', { id: 'u-mgr' })} day="2026-12-30" onDay={() => undefined} who="all" onOutcome={() => undefined} now={NOW} />);
    expect(html).toContain('aria-label="Colours"');
    expect(html).toMatch(/<button type="button" class="sl-cal-block" data-c="1"[^>]*aria-label="Wed 30 Dec, 11:00 am, 30 min · Advocate Ramesh · Office visit · Priya"/);
    expect(html).toContain('Karthik off');
    expect(html).not.toContain('data-off="true"');
    // Filtered to Karthik: his days off hatch the column, and no legend.
    const one = render(<CalendarBody cal={cal({ meetings: [] })} me={me('manager', { id: 'u-mgr' })} day="2026-12-30" onDay={() => undefined} who="u-rep2" onOutcome={() => undefined} now={NOW} />);
    expect(one.match(/data-off="true"/g)).toHaveLength(2);
    expect(one).not.toContain('aria-label="Colours"');
    expect(one).toContain('No meetings on this day.');
  });
});

describe('availability editor', () => {
  const avail = (over: Partial<SalesAvailability> = {}): SalesAvailability => ({
    userId: 'u-rep', name: 'Priya', role: 'rep', workHours: { days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00' },
    usesCompanyHours: true,
    timeOff: [{ id: 't1', userId: 'u-rep', userName: 'Priya', startsOn: '2027-01-02', endsOn: '2027-01-03', note: 'Pongal', createdAt: '2026-12-20T00:00:00Z' }],
    offToday: false, workingNow: true, ...over,
  });

  it('checks the hours and the dates before saving', () => {
    const d: HoursDraft = { own: true, days: [3, 1], from: '09:00', to: '17:00' };
    expect(hoursDraftProblem(d)).toBeNull();
    expect(hoursBody(d)).toEqual({ days: [1, 3], from: '09:00', to: '17:00' });
    expect(hoursBody({ ...d, own: false })).toBeNull();
    expect(hoursDraftProblem({ ...d, days: [] })).toBe('Pick at least one working day.');
    expect(hoursDraftProblem({ ...d, from: '17:00', to: '09:00' })).toBe('The start time must be before the end time.');
    expect(hoursDraftProblem({ ...d, from: '17:00', to: '17:00' })).toBe('The start time must be before the end time.');
    expect(hoursDraftProblem({ own: false, days: [], from: '', to: '' })).toBeNull();

    const today = '2026-12-30';
    expect(timeOffDraftProblem({ startsOn: '', endsOn: '', note: '' }, today)).toBe('Pick the first day off.');
    expect(timeOffDraftProblem({ startsOn: '2027-01-02', endsOn: '', note: '' }, today)).toBeNull();
    expect(timeOffDraftProblem({ startsOn: '2027-01-03', endsOn: '2027-01-02', note: '' }, today)).toBe('The last day must be on or after the first day.');
    expect(timeOffDraftProblem({ startsOn: '2026-12-01', endsOn: '2026-12-29', note: '' }, today)).toBe('That time is already over.');
    expect(timeOffDraftProblem({ startsOn: '2027-01-01', endsOn: addDays('2027-01-01', 91), note: '' }, today)).toMatch(/90 days/);
    expect(rangeLabel('2027-01-02', '2027-01-03')).toBe('2–3 Jan');
    expect(statusLine(avail({ offToday: true, workingNow: false }))).toBe('Off today');
  });

  it('shows the status, the hours choice and the time off list; read-only without edit rights', () => {
    const qc = client([[calendarKeys.availability, [avail()]], [salesTeamKeys.me, me('rep')]]);
    const html = render(<AvailabilityEditor userId="u-rep" canEdit />, qc);
    expect(html).toContain('Working now');
    expect(html).toContain('Company hours');
    expect(html).toContain('My own hours');
    expect(html).toMatch(/<input type="radio"[^>]*checked=""[^>]*\/>Company hours/);
    expect(html).toContain('2–3 Jan');
    expect(html).toContain('Pongal');
    expect(html).toContain('Add time off');
    expect(html).toContain('>Cancel time off</button>');
    expect(html).toContain('Save hours');

    const own = render(<AvailabilityEditor userId="u-rep" canEdit />, client([[calendarKeys.availability, [avail({ usesCompanyHours: false, workHours: { days: [1, 3], from: '09:00', to: '13:00' } })]], [salesTeamKeys.me, me('rep')]]));
    expect(own).toMatch(/<input type="checkbox" checked=""\/>Mon/);
    expect(own).toMatch(/<input type="checkbox"\/>Tue/);
    expect(own).toContain('<option value="09:00" selected="">9:00 am</option>');

    const ro = render(<AvailabilityEditor userId="u-rep" canEdit={false} />, client([[calendarKeys.availability, [avail()]], [salesTeamKeys.me, me('manager', { id: 'u-mgr' })]]));
    expect(ro).toContain('Company hours: Mon to Sat, 10:00 am to 7:00 pm');
    expect(ro).not.toContain('Save hours');
    expect(ro).not.toContain('>Cancel time off</button>');
    // Not on the sales team (a superadmin): nothing to edit.
    expect(render(<AvailabilityEditor userId="u-owner" canEdit />, client([[calendarKeys.availability, [avail()]]]))).toContain('sales staff only');
  });
});

describe('Book anyway', () => {
  const draft: MeetingDraft = {
    mode: 'PHONE', startsAt: '2027-01-02T11:00', durationMin: 30, address: '', mapUrl: '', joinUrl: '', note: '', assignedToId: '',
  };
  const away = { response: { status: 409, data: { code: 'rep_away', error: 'Priya is off that day' } } };

  it('a 409 rep_away shows the message; Book anyway sends the same meeting with allowAway', async () => {
    h.api.post.mockRejectedValueOnce(away).mockResolvedValueOnce(meeting());
    const first = await saveMeeting(draft, { leadId: 'l1', manager: false }).catch((e: unknown) => e);
    expect(repAwayMessage(first)).toBe('Priya is off that day');
    expect(h.api.post.mock.calls[0]![1]).not.toHaveProperty('allowAway');
    await saveMeeting(draft, { leadId: 'l1', manager: false, allowAway: true });
    expect(h.api.post).toHaveBeenLastCalledWith('/sales/meetings', expect.objectContaining({ leadId: 'l1', mode: 'PHONE', allowAway: true }));
    // Changing a meeting works the same way.
    h.api.patch.mockResolvedValueOnce(meeting());
    await saveMeeting(draft, { leadId: 'l1', meeting: meeting(), manager: false, allowAway: true });
    expect(h.api.patch).toHaveBeenLastCalledWith('/sales/meetings/m1', expect.objectContaining({ allowAway: true }));
    // Other errors are not "away".
    expect(repAwayMessage({ response: { status: 409, data: { code: 'slot_taken', error: 'x' } } })).toBeNull();
  });

  it('the notice reads plainly and has a Book anyway button', () => {
    const html = render(<AwayNotice message="That is outside Priya's working hours (10:00–19:00)" onBookAnyway={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('working hours (10:00–19:00)');
    expect(html).toContain('>Book anyway</button>');
  });
});

describe("the lead's language", () => {
  it('the lead page select shows the saved language; a new lead sends it only when chosen', () => {
    const html = render(<LeadLanguageSelect lead={{ id: 'l1', language: 'ta' }} />);
    expect(html).toContain('<option value="ta" selected="">Tamil</option>');
    expect(html).toContain('<option value="">Not set</option>');
    expect(html).toContain('Gujarati');
    const f = { name: 'Adv. Selvi', phone: '98450 12345', email: '', city: '', origin: 'walk_in' as const, note: '', assignedToId: '' };
    expect(newLeadBody({ ...f, language: 'ta' }, false)).toMatchObject({ language: 'ta' });
    expect(newLeadBody({ ...f, language: '' }, false)).not.toHaveProperty('language');
  });

  it('a live availability event refreshes the calendar and the person pages', () => {
    const qc = client([[calendarKeys.availability, []], [calendarKeys.calendar('2026-12-28', '2027-01-03', 'all'), { meetings: [] }]]);
    handleSalesEvent(qc, { type: 'availability.updated', userId: 'u-rep' }, { onAlert: () => undefined });
    expect(qc.getQueryState(calendarKeys.availability)?.isInvalidated).toBe(true);
    expect(qc.getQueryState(calendarKeys.calendar('2026-12-28', '2027-01-03', 'all'))?.isInvalidated).toBe(true);
  });
});

describe('browser test fixes', () => {
  it('short and late blocks: room for time + name, separate lanes, inside the grid', () => {
    const a = meeting({ id: 'a', startsAt: '2026-12-30T04:30:00Z', durationMin: 30 }); // 10:00-10:30
    const b = meeting({ id: 'b', startsAt: '2026-12-30T05:00:00Z', durationMin: 30 }); // 10:30, drawn over a's minimum height
    const late = meeting({ id: 'late', startsAt: '2026-12-29T13:48:00Z', durationMin: 45 }); // Tue 7:18 pm
    const range = gridHours([a, b, late]);
    expect(range.end).toBe(21 * 60);
    const placed = Object.fromEntries(placeWeek([a, b, late], '2026-12-28', range).map((p) => [p.meeting.id, p]));
    expect(placed.a).toMatchObject({ lane: 0, lanes: 2 });
    expect(placed.b).toMatchObject({ lane: 1, lanes: 2 });
    expect(placed.late!.top + placed.late!.height).toBeLessThanOrEqual(100);
  });

  it('tapping a block opens a sheet with the full details, the meeting buttons and Open deal', () => {
    const m = meeting({ outcomeMissing: true, note: 'Bring the brochure' });
    const html = render(<MeetingDetailSheet meeting={m} me={me('manager', { id: 'u-mgr' })} onClose={() => undefined} onOutcome={() => undefined} />);
    expect(html).toContain('Advocate Ramesh');
    expect(html).toContain('12 High Court Road, Chennai');
    expect(html).toContain('Bring the brochure');
    expect(html).toContain('Fill the meeting form');
    expect(html).toMatch(/<a class="btn" href="https:\/\/maps\.google\.com\/\?q=12"[^>]*>Map<\/a>/);
    expect(html).toMatch(/<a class="btn" href="\/sales\/leads\/l1"[^>]*>Open deal<\/a>/);
  });

  it('the book sheet gives the date and time the full width on phones', () => {
    const html = render(<MeetingSheet leadId="l1" leadName="Advocate Ramesh" me={me('rep')} onClose={() => undefined} />);
    expect(html).toContain('class="sl-two sl-when-row"');
  });

  it('the time off form shows its own error (no browser bubble)', () => {
    const html = render(<TimeOffForm userId="u-rep" onDone={() => undefined} />);
    expect(html).toContain('novalidate=""');
  });
});

describe('stale Accept pop-up', () => {
  it('a deal that moved away is recognised, and Open / Return check first', async () => {
    expect(dealGone({ response: { status: 404, data: { error: 'Lead not found' } } })).toBe(true);
    expect(dealGone({ response: { status: 403, data: { code: 'not_assignee' } } })).toBe(true);
    expect(dealGone({ response: { status: 500 } })).toBe(false);
    h.api.get.mockRejectedValueOnce({ response: { status: 404 } });
    expect(await stillMine('l1', 'u-rep')).toBe(false);
    h.api.get.mockResolvedValueOnce({ id: 'l1', assignedToId: 'u-rep2' });
    expect(await stillMine('l1', 'u-rep')).toBe(false);
    h.api.get.mockResolvedValueOnce({ id: 'l1', assignedToId: 'u-rep' });
    expect(await stillMine('l1', 'u-rep')).toBe(true);
    // A network error: let the lead page say what is wrong.
    h.api.get.mockRejectedValueOnce(new Error('offline'));
    expect(await stillMine('l1', 'u-rep')).toBe(true);
  });

  it('a live lead.updated refreshes the alerts, so the pop-up closes', () => {
    const qc = client([[salesTeamKeys.notifications, []]]);
    handleSalesEvent(qc, { type: 'lead.updated', leadId: 'l1' }, { onAlert: () => undefined });
    expect(qc.getQueryState(salesTeamKeys.notifications)?.isInvalidated).toBe(true);
  });
});
