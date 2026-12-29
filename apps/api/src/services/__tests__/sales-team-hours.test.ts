import { describe, expect, it } from 'vitest';
import { addWorkingMinutes } from '../../lib/sales/working-hours';
import {
  addOwnWorkingMinutes, awayReason, COMPANY_HOURS, dayRangeLabel, hoursLabel, hoursProblem, insideHours, istDate, isOffOn, parseWorkHours, pickRoundRobin,
  readinessTier, timeOffProblem, type Candidate,
} from '../sales-team/hours';

// Working hours and time off for sales staff (sales-team.md Phase 2): pure rules, India time.
// Monday 28 Dec 2026. 10:00 IST = 04:30 UTC.
const ist = (ymd: string, hhmm: string) => new Date(`${ymd}T${hhmm}:00+05:30`);

describe('hours', () => {
  it('company hours are Mon-Sat 10:00-19:00', () => {
    expect(COMPANY_HOURS).toEqual({ days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00' });
    expect(hoursLabel(COMPANY_HOURS)).toBe('Mon–Sat, 10:00–19:00');
    expect(hoursLabel({ days: [1, 3, 5], from: '09:00', to: '13:00' })).toBe('Mon, Wed, Fri, 09:00–13:00');
  });

  it('checks days and times', () => {
    expect(hoursProblem({ days: [], from: '10:00', to: '19:00' })).toMatch(/at least one/);
    expect(hoursProblem({ days: [1, 1], from: '10:00', to: '19:00' })).toMatch(/only once/);
    expect(hoursProblem({ days: [7], from: '10:00', to: '19:00' })).toMatch(/0 \(Sunday\)/);
    expect(hoursProblem({ days: [1], from: '9:00', to: '19:00' })).toMatch(/24-hour/);
    expect(hoursProblem({ days: [1], from: '24:00', to: '25:00' })).toMatch(/24-hour/);
    expect(hoursProblem({ days: [1], from: '19:00', to: '10:00' })).toMatch(/before the end/);
    expect(hoursProblem({ days: [1], from: '10:00', to: '10:00' })).toMatch(/before the end/);
    expect(hoursProblem({ days: [0, 6], from: '08:30', to: '12:00' })).toBeNull();
  });

  it('reads stored hours, sorted; broken ones fall back to company hours (null)', () => {
    expect(parseWorkHours({ days: [5, 1], from: '09:00', to: '17:00' })).toEqual({ days: [1, 5], from: '09:00', to: '17:00' });
    expect(parseWorkHours('{"days":[2],"from":"11:00","to":"12:00"}')).toEqual({ days: [2], from: '11:00', to: '12:00' });
    expect(parseWorkHours({ days: [1], from: '18:00', to: '09:00' })).toBeNull();
    expect(parseWorkHours(null)).toBeNull();
  });

  it('a meeting must start and end inside the hours, on a working day (IST)', () => {
    const h = COMPANY_HOURS;
    expect(insideHours(h, ist('2026-12-28', '10:00'))).toBe(true);
    expect(insideHours(h, ist('2026-12-28', '09:59'))).toBe(false);
    expect(insideHours(h, ist('2026-12-28', '19:00'))).toBe(false);
    expect(insideHours(h, ist('2026-12-28', '18:15'), ist('2026-12-28', '19:00'))).toBe(true);
    expect(insideHours(h, ist('2026-12-28', '18:30'), ist('2026-12-28', '19:15'))).toBe(false);
    expect(insideHours(h, ist('2027-01-03', '11:00'))).toBe(false); // Sunday
    // 23:30 UTC Sunday is 05:00 IST Monday: before the hours, not "Sunday".
    expect(insideHours({ days: [1], from: '05:00', to: '06:00' }, new Date('2027-01-03T23:30:00Z'))).toBe(true);
  });
});

describe('time off', () => {
  it('dates are IST and both ends are included', () => {
    expect(istDate(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01');
    const off = [{ startsOn: '2027-01-02', endsOn: '2027-01-03' }];
    expect(isOffOn(off, '2027-01-01')).toBe(false);
    expect(isOffOn(off, '2027-01-02')).toBe(true);
    expect(isOffOn(off, '2027-01-03')).toBe(true);
    expect(isOffOn(off, '2027-01-04')).toBe(false);
  });

  it('checks the dates', () => {
    const today = '2026-12-30';
    expect(timeOffProblem({ startsOn: '2027-1-2', endsOn: '2027-01-03' }, today)).toMatch(/dates like/);
    expect(timeOffProblem({ startsOn: '2027-02-30', endsOn: '2027-03-01' }, today)).toMatch(/dates like/);
    expect(timeOffProblem({ startsOn: '2027-01-03', endsOn: '2027-01-02' }, today)).toMatch(/on or after/);
    expect(timeOffProblem({ startsOn: '2027-01-01', endsOn: '2027-04-02' }, today)).toMatch(/90 days/);
    expect(timeOffProblem({ startsOn: '2027-01-01', endsOn: '2027-04-01' }, today)).toBeNull();
    expect(timeOffProblem({ startsOn: '2026-12-20', endsOn: '2026-12-29' }, today)).toMatch(/already over/);
    expect(timeOffProblem({ startsOn: '2026-12-20', endsOn: '2026-12-30' }, today)).toBeNull();
  });

  it('labels a range in plain words', () => {
    expect(dayRangeLabel({ startsOn: '2027-01-02', endsOn: '2027-01-02' })).toBe('2 Jan');
    expect(dayRangeLabel({ startsOn: '2027-01-02', endsOn: '2027-01-03' })).toBe('2–3 Jan');
    expect(dayRangeLabel({ startsOn: '2026-12-30', endsOn: '2027-01-02' })).toBe('30 Dec – 2 Jan');
  });

  it('says why someone is away', () => {
    const p = { name: 'Priya', workHours: COMPANY_HOURS, timeOff: [{ startsOn: '2026-12-29', endsOn: '2026-12-29' }] };
    expect(awayReason(p, ist('2026-12-29', '11:00'))).toBe('Priya is off that day');
    expect(awayReason(p, ist('2026-12-28', '20:00'))).toBe("That is outside Priya's working hours (10:00–19:00)");
    expect(awayReason(p, ist('2027-01-03', '11:00'))).toBe("That is outside Priya's working hours (Mon–Sat, 10:00–19:00)");
    expect(awayReason(p, ist('2026-12-28', '11:00'), ist('2026-12-28', '11:45'))).toBeNull();
  });
});

describe('round-robin pick', () => {
  const base = (id: string, over: Partial<Candidate> = {}): Candidate => ({
    id, workHours: COMPANY_HOURS, timeOff: [], city: null, languages: [], lastAssignedAt: null, createdAt: new Date('2026-01-01'), ...over,
  });

  it('readiness: working now, later today, tomorrow; none in 14 days', () => {
    expect(readinessTier(COMPANY_HOURS, [], ist('2026-12-28', '11:00'))).toBe(0);
    expect(readinessTier(COMPANY_HOURS, [], ist('2026-12-28', '08:00'))).toBe(1);
    expect(readinessTier(COMPANY_HOURS, [], ist('2026-12-28', '20:00'))).toBe(2);
    expect(readinessTier(COMPANY_HOURS, [{ startsOn: '2026-12-29', endsOn: '2026-12-30' }], ist('2026-12-28', '20:00'))).toBe(4);
    expect(readinessTier(COMPANY_HOURS, [], ist('2027-01-02', '20:00'))).toBe(3); // Saturday night -> Monday
    expect(readinessTier(COMPANY_HOURS, [{ startsOn: '2026-12-28', endsOn: '2027-03-01' }], ist('2026-12-28', '11:00'))).toBe(Infinity);
  });

  it('skips someone off today; prefers people working now', () => {
    const now = ist('2026-12-28', '11:00');
    const off = base('a', { timeOff: [{ startsOn: '2026-12-28', endsOn: '2026-12-28' }] });
    const late = base('b', { workHours: { days: [1], from: '15:00', to: '19:00' } });
    const on = base('c', { lastAssignedAt: new Date('2026-12-28T00:00:00Z') });
    expect(pickRoundRobin([off, late, on], { city: null, language: null }, now, true)?.id).toBe('c');
    // Nobody working now, inside company hours too: whoever starts first next (late, at 15:00 today).
    expect(pickRoundRobin([off, late], { city: null, language: null }, now, true)?.id).toBe('b');
    expect(pickRoundRobin([], { city: null, language: null }, now, true)).toBeNull();
  });

  it('never strands a lead: a Saturday with a Mon-Fri team, a day everyone is off; long leave is never picked', () => {
    const lead = { city: null, language: null };
    const monFri = base('mf', { workHours: { days: [1, 2, 3, 4, 5], from: '10:00', to: '19:00' } });
    expect(pickRoundRobin([monFri], lead, ist('2027-01-02', '12:00'), true)?.id).toBe('mf'); // Saturday noon
    const offToday = (id: string, last?: string) => base(id, { timeOff: [{ startsOn: '2026-12-28', endsOn: '2026-12-28' }], lastAssignedAt: last ? new Date(last) : null });
    expect(pickRoundRobin([offToday('x', '2026-12-27T00:00:00Z'), offToday('y')], lead, ist('2026-12-28', '11:00'), true)?.id).toBe('y');
    const longOff = (id: string) => base(id, { timeOff: [{ startsOn: '2026-12-28', endsOn: '2027-03-01' }] });
    // Everyone on long leave (nobody works in the next 14 days): no pick, the lead waits in Unassigned.
    expect(pickRoundRobin([longOff('p'), longOff('q')], lead, ist('2026-12-28', '11:00'), true)).toBeNull();
    // Someone back within the 14 days gets it over the one still away.
    const backSoon = base('r', { timeOff: [{ startsOn: '2026-12-28', endsOn: '2027-01-05' }] });
    expect(pickRoundRobin([longOff('p'), backSoon], lead, ist('2026-12-28', '11:00'), true)?.id).toBe('r');
  });

  it('at night, whoever works first next; fairness among them', () => {
    const night = ist('2026-12-28', '22:00');
    const a = base('a', { lastAssignedAt: new Date('2026-12-28T05:00:00Z') });
    const b = base('b', { lastAssignedAt: new Date('2026-12-27T05:00:00Z') });
    const offTomorrow = base('c', { timeOff: [{ startsOn: '2026-12-29', endsOn: '2026-12-29' }] });
    expect(pickRoundRobin([a, b, offTomorrow], { city: null, language: null }, night, true)?.id).toBe('b');
  });

  it('city, then language, then the oldest last lead; nobody matching still gets a pick', () => {
    const now = ist('2026-12-28', '11:00');
    const fresh = base('fresh');
    const chennai = base('chennai', { city: ' Chennai ', lastAssignedAt: new Date('2026-12-28T04:00:00Z') });
    const tamil = base('tamil', { languages: ['ta', 'en'], lastAssignedAt: new Date('2026-12-28T04:00:00Z') });
    const lead = { city: 'chennai', language: 'ta' };
    expect(pickRoundRobin([fresh, tamil, chennai], lead, now, true)?.id).toBe('chennai');
    expect(pickRoundRobin([fresh, tamil], lead, now, true)?.id).toBe('tamil');
    expect(pickRoundRobin([fresh, tamil, chennai], lead, now, false)?.id).toBe('fresh');
    expect(pickRoundRobin([fresh, tamil], { city: 'Madurai', language: 'hi' }, now, true)?.id).toBe('fresh');
  });
});

describe("the accept clock on the person's own hours", () => {
  it('is the company clock for company hours and no time off', () => {
    for (const at of [ist('2026-12-28', '09:00'), ist('2026-12-28', '11:00'), ist('2026-12-28', '18:55'), ist('2027-01-02', '20:00'), ist('2027-01-03', '12:00')]) {
      expect(addOwnWorkingMinutes(COMPANY_HOURS, [], at, 10).toISOString()).toBe(addWorkingMinutes(at, 10).toISOString());
    }
  });
  it('starts at their own next working minute and skips their days off', () => {
    const afternoons = { days: [1, 2, 3, 4, 5], from: '14:00', to: '19:00' };
    expect(addOwnWorkingMinutes(afternoons, [], ist('2026-12-28', '10:00'), 10)).toEqual(ist('2026-12-28', '14:10'));
    expect(addOwnWorkingMinutes(afternoons, [], ist('2026-12-28', '18:55'), 10)).toEqual(ist('2026-12-29', '14:05'));
    expect(addOwnWorkingMinutes(afternoons, [], ist('2027-01-01', '20:00'), 10)).toEqual(ist('2027-01-04', '14:10')); // Fri night -> Mon
    const off = [{ startsOn: '2026-12-28', endsOn: '2026-12-29' }];
    expect(addOwnWorkingMinutes(COMPANY_HOURS, off, ist('2026-12-28', '11:00'), 10)).toEqual(ist('2026-12-30', '10:10'));
  });
});
