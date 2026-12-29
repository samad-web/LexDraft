import { describe, expect, it } from 'vitest';
import { fmtAdminDate, fmtAdminDateTime, fmtAdminTime } from '../dates';

describe('admin dates (India time)', () => {
  it('date and time: "29 Dec 2026, 8:28 pm"', () => {
    expect(fmtAdminDateTime('2026-12-29T14:58:00Z')).toBe('29 Dec 2026, 8:28 pm');
  });
  it('date only, in IST (just after midnight IST is the next day)', () => {
    expect(fmtAdminDate('2026-12-29T19:00:00Z')).toBe('30 Dec 2026');
  });
  it('time with lower-case am/pm', () => {
    expect(fmtAdminTime('2026-12-29T03:30:00Z')).toBe('9:00 am');
  });
  it('empty or bad input gives the fallback', () => {
    expect(fmtAdminDate(null)).toBe('-');
    expect(fmtAdminDateTime('nope', '')).toBe('');
  });
});
