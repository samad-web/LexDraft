import { describe, expect, it } from 'vitest';
import { icsTime } from '../CalendarView';

// QA 2026-12-29: Export ICS crashed ("Invalid time value") on "10:30 AM".
describe('icsTime', () => {
  it('reads 24-hour and 12-hour hearing times', () => {
    expect(icsTime('10:30')).toEqual({ hh: '10', mm: '30' });
    expect(icsTime('10:30 AM')).toEqual({ hh: '10', mm: '30' });
    expect(icsTime('2:15 PM')).toEqual({ hh: '14', mm: '15' });
    expect(icsTime('12:00 pm')).toEqual({ hh: '12', mm: '00' });
    expect(icsTime('12:05 a.m.')).toEqual({ hh: '00', mm: '05' });
  });
  it('falls back to 10:00 for blank or unreadable times', () => {
    expect(icsTime('')).toEqual({ hh: '10', mm: '00' });
    expect(icsTime(undefined)).toEqual({ hh: '10', mm: '00' });
    expect(icsTime('after lunch')).toEqual({ hh: '10', mm: '00' });
    expect(icsTime('25:00')).toEqual({ hh: '10', mm: '00' });
  });
});
