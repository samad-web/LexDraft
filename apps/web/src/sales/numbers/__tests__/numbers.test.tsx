/** Numbers pages (Phase 2): formatting, the periods in India time, the
 *  stat tiles, the team table and cards, the person page and the Team page.
 *  The API is mocked at the app's api helper (no network). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesNumbers, SalesNumbersPerson, SalesNumbersRow, SalesStaffMember } from '@lexdraft/types';
import { me } from '../../__tests__/fixtures';

const h = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ui: { showToast: () => undefined },
}));
vi.mock('@/lib/api', () => ({ api: h.api, apiClient: { defaults: { baseURL: '' } } }));
vi.mock('@/store/ui', () => {
  const useUIStore = (sel: (s: typeof h.ui) => unknown) => sel(h.ui);
  useUIStore.getState = () => h.ui;
  return { useUIStore };
});
vi.mock('@/store/auth', () => {
  const s = { user: { id: 'u-rep' } };
  const useAuthStore = (sel: (x: typeof s) => unknown) => sel(s);
  useAuthStore.getState = () => s;
  return { useAuthStore };
});

import { salesTeamKeys } from '../../api';
import { languageName, TeamList, TeamView } from '../../views/TeamView';
import { numbersApi, numbersKeys } from '../numbers-api';
import { fmtInr, fmtMinutes, fmtPercent, fmtRange, groupIndian, periodRange } from '../numbers-format';
import { Breakdowns, StatTiles, TeamNumbersTable, tilesFor } from '../NumbersParts';
import { PersonPage } from '../PersonView';

const client = (seed: Array<[readonly unknown[], unknown]> = []) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return qc;
};
const render = (ui: ReactNode, qc = client()) =>
  renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={['/sales']}>{ui}</MemoryRouter></QueryClientProvider>);

const zero: SalesNumbersRow = {
  assigned: 0, accepted: 0, returned: 0, medianAcceptMin: null, medianFirstResponseMin: null, meetingsBooked: 0, meetingsHeld: 0,
  noShows: 0, formsMissing: 0, won: 0, lost: 0, conversion: null, wonValue: 0,
};
const person = (userId: string, name: string, over: Partial<SalesNumbersPerson> = {}): SalesNumbersPerson => ({
  ...zero, userId, name, role: 'rep', ...over,
});
const arun = person('u-rep', 'Priya', {
  assigned: 5, accepted: 2, returned: 1, medianAcceptMin: 6, medianFirstResponseMin: 80, meetingsBooked: 3, meetingsHeld: 1,
  noShows: 1, formsMissing: 1, won: 2, lost: 1, conversion: 0.4, wonValue: 123456,
});
const bala = person('u-rep2', 'Karthik', { assigned: 1, accepted: 1, medianAcceptMin: 0.5, conversion: 0 });
const numbers = (people: SalesNumbersPerson[], over: Partial<SalesNumbers> = {}): SalesNumbers => ({
  from: '2026-12-01', to: '2026-12-30', people,
  total: { ...arun, assigned: 6, accepted: 3, won: 2, conversion: 2 / 6, wonValue: 123456 },
  bySource: [
    { source: 'SIGNUP', label: 'Signed up', leads: 4, won: 1, conversion: 0.25 },
    { source: 'DEMO', label: 'Demo booking', leads: 2, won: 1, conversion: 0.5 },
  ],
  byMode: [{ mode: 'VISIT', label: 'In-person visit', booked: 3, held: 1, won: 1 }],
  ...over,
});

beforeEach(() => { for (const f of Object.values(h.api)) f.mockReset(); });

describe('formatting', () => {
  it('minutes as "4 min" or "1 h 20 min"', () => {
    expect(fmtMinutes(null)).toBe('—');
    expect(fmtMinutes(0.4)).toBe('Under 1 min');
    expect(fmtMinutes(4)).toBe('4 min');
    expect(fmtMinutes(4.6)).toBe('5 min');
    expect(fmtMinutes(59.4)).toBe('59 min');
    expect(fmtMinutes(60)).toBe('1 h');
    expect(fmtMinutes(80)).toBe('1 h 20 min');
    expect(fmtMinutes(23 * 60 + 59)).toBe('23 h 59 min');
    expect(fmtMinutes(27 * 60)).toBe('1 d 3 h');
    expect(fmtMinutes(48 * 60)).toBe('2 d');
  });

  it('percentages with no decimals', () => {
    expect(fmtPercent(null)).toBe('—');
    expect(fmtPercent(0)).toBe('0%');
    expect(fmtPercent(0.4)).toBe('40%');
    expect(fmtPercent(1 / 3)).toBe('33%');
    expect(fmtPercent(0.666)).toBe('67%');
    expect(fmtPercent(1.5)).toBe('150%');
  });

  it('money in rupees, Indian grouping', () => {
    expect(fmtInr(0)).toBe('₹0');
    expect(fmtInr(699)).toBe('₹699');
    expect(fmtInr(6990)).toBe('₹6,990');
    expect(fmtInr(123456)).toBe('₹1,23,456');
    expect(fmtInr(12345678.4)).toBe('₹1,23,45,678');
    expect(groupIndian(100000)).toBe('1,00,000');
    expect(fmtInr(null)).toBe('₹0');
  });
});

describe('periods, in India time', () => {
  it('this week starts on Monday; this month on the 1st; last month is whole', () => {
    // Wed 30 Dec 2026, 10:00 IST.
    const now = new Date('2026-12-30T04:30:00Z');
    expect(periodRange('week', now)).toEqual({ from: '2026-12-28', to: '2026-12-30' });
    expect(periodRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-30' });
    expect(periodRange('last_month', now)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
  });

  it('uses the India date, not the phone clock or UTC', () => {
    // 31 Dec 2026 19:00 UTC is already 1 Jan 2027 (Friday) 00:30 in India.
    const now = new Date('2026-12-31T19:00:00Z');
    expect(periodRange('month', now)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(periodRange('last_month', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodRange('week', now)).toEqual({ from: '2026-12-28', to: '2027-01-01' });
    // A Sunday belongs to the week that started on Monday.
    expect(periodRange('week', new Date('2027-01-03T06:00:00Z'))).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    // March: last month is February (28 days in 2027).
    expect(periodRange('last_month', new Date('2027-03-05T06:00:00Z'))).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  });

  it('shows the range in words', () => {
    expect(fmtRange('2026-12-01', '2026-12-30')).toBe('1 Dec – 30 Dec');
    expect(fmtRange('2026-12-30', '2026-12-30')).toBe('30 Dec');
  });

  it('asks the server for those days, and a person only when given', async () => {
    h.api.get.mockResolvedValue(numbers([arun]));
    await numbersApi.numbers({ from: '2026-12-01', to: '2026-12-30' });
    expect(h.api.get).toHaveBeenLastCalledWith('/sales/numbers', { from: '2026-12-01', to: '2026-12-30' });
    await numbersApi.numbers({ from: '2026-12-01', to: '2026-12-30', userId: 'u-rep2' });
    expect(h.api.get).toHaveBeenLastCalledWith('/sales/numbers', { from: '2026-12-01', to: '2026-12-30', userId: 'u-rep2' });
  });
});

describe('tiles', () => {
  it('the seven tiles, each with a plain explanation', () => {
    const t = tilesFor(arun);
    expect(t.map((x) => x.label)).toEqual(['Deals given', 'Accepted', 'Median time to accept', 'First response', 'Meetings held', 'Won', 'Conversion']);
    expect(t.map((x) => x.value)).toEqual(['5', '2', '6 min', '1 h 20 min', '1', '2', '40%']);
    expect(t.every((x) => x.hint.length > 5)).toBe(true);
    expect(t.find((x) => x.key === 'accepted')!.hint).toBe('1 given back or not accepted in time.');
    expect(t.find((x) => x.key === 'held')!.hint).toBe('3 booked, 1 no-show, 1 without the form.');
    expect(t.find((x) => x.key === 'won')!.hint).toBe('₹1,23,456 in paid deals. 1 lost.');
  });

  it('nothing yet: dashes, not zeros, for times and conversion', () => {
    const html = render(<StatTiles row={zero} />);
    expect(html).toContain('Deals given');
    expect((html.match(/—/g) ?? []).length).toBe(3);
  });
});

describe('the team table and cards', () => {
  it('a card per person (phones) and a table with a team row (from 900 px), both linking to the person', () => {
    const html = render(<TeamNumbersTable data={numbers([arun, bala])} />);
    expect(html).toContain('class="sl-list sl-num-cards"');
    expect(html).toContain('class="sl-num-table"');
    expect((html.match(/href="\/sales\/team\/u-rep"/g) ?? []).length).toBe(2);
    expect((html.match(/href="\/sales\/team\/u-rep2"/g) ?? []).length).toBe(2);
    expect(html).toContain('<th scope="row">Team</th>');
    expect(html).toContain('₹1,23,456');
    expect(html).toContain('1 h 20 min');
    expect(html).toContain('Under 1 min');
    expect(html).toContain('1 given back · 1 no-show · 1 form missing · 1 lost');
  });

  it('by source and by type as bars with text values', () => {
    const html = render(<Breakdowns data={numbers([arun])} />);
    expect(html).toContain('New leads by source');
    expect(html).toContain('4 leads · 1 won (25%)');
    expect(html).toContain('style="width:100%"');
    expect(html).toContain('style="width:50%"');
    expect(html).toContain('3 booked · 1 held · 1 won');
    expect(render(<Breakdowns data={numbers([], { bySource: [], byMode: [] })} />)).toContain('No meetings in this period.');
  });

  it('team cards link to the person page', () => {
    const staff: SalesStaffMember = {
      id: 'u-rep2', name: 'Karthik', email: 'k@difai.test', role: 'rep', phone: null, city: 'Madurai', languages: ['ta'], available: true,
      status: 'active', invitedAt: '2026-12-01T00:00:00Z', passwordSetAt: '2026-12-01T00:00:00Z', mfaEnrolled: true, lastSeenAt: null,
      openLeads: 3, pendingAccept: 1, meetingsToday: 2,
    };
    const html = render(<TeamList people={[{ ...staff, languages: ['ta', 'en', 'xx'] }]} />);
    expect(html).toContain('href="/sales/team/u-rep2"');
    expect(html).toContain('Karthik');
    // Language names, not codes.
    expect(html).toContain('Tamil, English, XX');
    expect(html).not.toContain('TA, EN');
    expect(['hi', 'te', 'kn', 'ml', 'mr', 'bn', 'gu', 'TA'].map(languageName))
      .toEqual(['Hindi', 'Telugu', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Tamil']);
  });

  it('the Team page: My page link, Team numbers on top, then the people', () => {
    h.api.get.mockReturnValue(new Promise(() => undefined));
    const html = render(<TeamView />, client([[salesTeamKeys.team, []]]));
    expect(html).toContain('href="/sales/me"');
    expect(html).toContain('My page');
    expect(html.indexOf('Team numbers')).toBeGreaterThan(-1);
    expect(html.indexOf('Team numbers')).toBeLessThan(html.indexOf('People'));
    expect(html).toContain('This week');
    expect(html).toContain('Last month');
  });
});

describe('the person page', () => {
  const month = periodRange('month');
  it('/sales/me for a rep: name, role, tiles, the morning email switch', () => {
    const qc = client([
      [numbersKeys.numbers(month.from, month.to, 'u-rep'), numbers([arun])],
      [numbersKeys.preferences, { morningEmail: true, teamMorningEmail: true }],
    ]);
    const html = render(<PersonPage me={me('rep')} userId="u-rep" />, qc);
    expect(html).toContain('Priya');
    expect(html).toContain('>Sales<');
    expect(html).toContain('My numbers');
    expect(html).toContain('Median time to accept');
    expect(html).toContain('Morning email at 8:30');
    expect(html).toContain('aria-checked="true"');
    expect(html).not.toContain('← Team');
  });

  it("a manager's own page is their own numbers (not the team's), with the switch", () => {
    const qc = client([
      [numbersKeys.numbers(month.from, month.to, 'u-rep'), numbers([person('u-rep', 'Priya', { role: 'manager', assigned: 9 })])],
      [numbersKeys.numbers(month.from, month.to, 'all'), numbers([arun, bala])],
      [numbersKeys.preferences, { morningEmail: false, teamMorningEmail: true }],
    ]);
    const html = render(<PersonPage me={me('manager')} userId="u-rep" />, qc);
    expect(html).toContain('Sales manager');
    expect(html).toMatch(/Deals given<\/span><b class="sl-num-value">9</);
    expect(html).not.toContain('Karthik');
    expect(html).toContain('aria-checked="false"');
  });

  it('the switch is off and disabled, with a note, when the owner turned it off for the team', () => {
    const qc = client([
      [numbersKeys.numbers(month.from, month.to, 'u-rep'), numbers([arun])],
      [numbersKeys.preferences, { morningEmail: true, teamMorningEmail: false }],
    ]);
    const html = render(<PersonPage me={me('rep')} userId="u-rep" />, qc);
    expect(html).toMatch(/role="switch" aria-checked="false" class="sl-switch" disabled=""/);
    expect(html).toContain('Morning emails are turned off for the whole team by the owner.');
    expect(html).toContain('aria-describedby="sl-morning-team-off"');
  });

  it("a superadmin's own page has no morning email switch", () => {
    const qc = client([[numbersKeys.numbers(month.from, month.to, 'u-rep'), numbers([person('u-rep', 'Priya', { role: 'owner' })])]]);
    const html = render(<PersonPage me={me('owner')} userId="u-rep" />, qc);
    expect(html).toContain('Owner');
    expect(html).not.toContain('Morning email');
  });

  it("a manager on someone else's page: back to Team, their numbers, no switch", () => {
    const qc = client([[numbersKeys.numbers(month.from, month.to, 'u-rep2'), numbers([bala])]]);
    const html = render(<PersonPage me={me('manager')} userId="u-rep2" />, qc);
    expect(html).toContain('href="/sales/team"');
    expect(html).toContain('← Team');
    expect(html).toContain('Karthik');
    expect(html).toContain('Under 1 min');
    expect(html).not.toContain('Morning email');
  });
});

describe('phone layout', () => {
  it('numbers CSS: own heading, 44 px taps, the table only from 900 px, tokens only', () => {
    const css = readFileSync(resolve(__dirname, '../../sales-team.css'), 'utf8');
    const part = css.slice(css.indexOf('/* numbers */'));
    expect(css).toContain('/* numbers */');
    expect(part).toMatch(/\.sl-num-period button \{ min-height: 44px; \}/);
    expect(part).toMatch(/\.sl-num-back \{[^}]*min-height: 44px/);
    expect(part).toMatch(/\.sl-num-table-wrap \{ display: none;/);
    expect(part).toMatch(/@media \(min-width: 900px\) \{\s*\.sl-num-table-wrap \{ display: block; \}\s*\.sl-num-cards \{ display: none; \}/);
    expect(part).toMatch(/\.sl-num-tiles \{[^}]*repeat\(2, minmax\(0, 1fr\)\)/);
    expect(part).not.toMatch(/#[0-9a-f]{3,6}\b/i);
    // A disabled switch looks disabled (light and dark: opacity, not a colour).
    expect(css).toMatch(/\.sl-switch:disabled, \.sl-switch\[aria-disabled='true'\] \{[^}]*opacity: 0\.5;[^}]*cursor: not-allowed;/);
    // No fixed widths that could push a 360 px screen sideways.
    expect(part).not.toMatch(/(?<!max-|min-)width: \d{3,}px/);
  });
});
