/** land-records-tn-gate.md: the access rule (AC1-AC5) without the database. */
import { describe, expect, it } from 'vitest';
import { decideLandAccess } from '../land-access';

const d = (o: Partial<{ platformOn: boolean; firmMode: 'on' | 'off' | null }>) =>
  decideLandAccess({ platformOn: true, firmMode: null, ...o });

describe('Land Records access rule', () => {
  it('coming soon for everyone by default (owner 2026-12-22)', () => {
    expect(d({})).toBe('coming_soon');
  });
  it('AC4 platform off disables everyone, a firm override cannot bypass it', () => {
    expect(d({ platformOn: false })).toBe('disabled');
    expect(d({ platformOn: false, firmMode: 'on' })).toBe('disabled');
  });
  it('AC5 firm override on gives access; off disables', () => {
    expect(d({ firmMode: 'on' })).toBe('available');
    expect(d({ firmMode: 'off' })).toBe('disabled');
  });
});
