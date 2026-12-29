import { describe, expect, it } from 'vitest';
import { dayLabel } from '../case-pipeline.service';

// iPhone check 2026-12-30: the case timeline read "Hearing — 2027-01-08".
describe('case timeline day labels', () => {
  it('reads like a date, Indian style', () => {
    expect(dayLabel('2027-01-08')).toBe('8 Jan 2027');
    expect(dayLabel('2026-12-31')).toBe('31 Dec 2026');
  });
  it('passes anything that is not a plain day through unchanged', () => {
    expect(dayLabel(null)).toBeNull();
    expect(dayLabel('soon')).toBe('soon');
  });
});
