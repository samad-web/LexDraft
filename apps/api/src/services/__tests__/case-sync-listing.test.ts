import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../db/client', () => ({ db: () => null }));

import { buildCasePatch, hearingRowsFromHistory, listingDate } from '../case-sync.service';
import type { CaseHistory } from '../../lib/ecourts/types';

// 7 Dec 2026, 10:00 IST - the day of the client report.
beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-07T04:30:00Z')); });
afterAll(() => { vi.useRealTimers(); });

const hist = (over: Partial<CaseHistory>): CaseHistory => ({
  cino: 'TNCH010000012025', court_name: 'City Civil Court', purpose_name: 'Hearing',
  historyOfCaseHearing: [
    { todays_date: '2026-11-10', todays_date1: '10-11-2026', nextdate: '07-12-2026', purpose: 'Hearing', judge_name: 'J1' },
  ],
  ...over,
} as unknown as CaseHistory);

const pre = (next_hearing: string | null) => ({ next_hearing, status: 'Active', title: 't', client: 'c', type: 'OS', practice_area: 'Civil' } as never);

describe('listingDate', () => {
  it('uses date_next_list when eCourts gives it', () => {
    expect(listingDate(hist({ date_next_list: '2026-12-20', date_last_list: '2026-12-07' }))).toBe('2026-12-20');
  });
  it('client report: no next date, last listed today -> today', () => {
    expect(listingDate(hist({ date_last_list: '2026-12-07' }))).toBe('2026-12-07');
  });
  it('no next date and no last-listed -> newest history next date', () => {
    expect(listingDate(hist({}))).toBe('2026-12-07');
  });
  it('0000-00-00 filler counts as no date', () => {
    expect(listingDate(hist({ date_next_list: '0000-00-00', date_last_list: '0000-00-00', historyOfCaseHearing: [] }))).toBeNull();
  });
  it('disposed case has no listing', () => {
    expect(listingDate(hist({ disp_name: 'DISMISSED', date_next_list: '2026-12-20' }))).toBeNull();
  });
});

describe('buildCasePatch next_hearing', () => {
  it('client report: sets next_hearing to today from last-listed', () => {
    expect(buildCasePatch(pre(null), hist({ date_last_list: '2026-12-07' }), null, false).next_hearing).toBe('2026-12-07');
  });
  it('does not wipe the advocate date when eCourts has no date', () => {
    const p = buildCasePatch(pre('2026-12-15'), hist({ historyOfCaseHearing: [] }), null, false);
    expect(p.next_hearing).toBeUndefined();
  });
  it('a past last-listed date never becomes next_hearing', () => {
    const p = buildCasePatch(pre('2026-12-15'), hist({ date_last_list: '2026-11-10', historyOfCaseHearing: [] }), null, false);
    expect(p.next_hearing).toBeUndefined();
  });
  it('0000-00-00 does not reach the date column', () => {
    const p = buildCasePatch(pre(null), hist({ date_next_list: '0000-00-00', historyOfCaseHearing: [] }), null, false);
    expect(p.next_hearing).toBeUndefined();
  });
  it('disposed still clears next_hearing', () => {
    expect(buildCasePatch(pre('2026-12-15'), hist({ disp_name: 'ALLOWED' }), null, false).next_hearing).toBeNull();
  });
});

describe('hearingRowsFromHistory', () => {
  it('client report: today\'s listing appears as a today row next to the last hearing', () => {
    const rows = hearingRowsFromHistory(hist({ date_last_list: '07-12-2026' }), 'case-1', 'A v. B');
    expect(rows.map((r) => [r.hearing_date, r.status])).toEqual([['2026-11-10', 'past'], ['2026-12-07', 'today']]);
  });
  it('no duplicate row when the history already has business on the listed day', () => {
    const rows = hearingRowsFromHistory(hist({ date_last_list: '2026-11-10', historyOfCaseHearing: [
      { todays_date: '2026-11-10', todays_date1: '10-11-2026', nextdate: '', purpose: 'Hearing', judge_name: 'J1' } as never,
    ] }), 'case-1', 'A v. B');
    expect(rows).toHaveLength(1);
  });
  it('future next date is upcoming', () => {
    const rows = hearingRowsFromHistory(hist({ date_next_list: '2026-12-20' }), 'case-1', 'A v. B');
    expect(rows.at(-1)).toMatchObject({ hearing_date: '2026-12-20', status: 'upcoming' });
  });
  it('disposed case adds no listing row', () => {
    const rows = hearingRowsFromHistory(hist({ disp_name: 'ALLOWED', date_next_list: '2026-12-20' }), 'case-1', 'A v. B');
    expect(rows).toHaveLength(1);
  });
});
