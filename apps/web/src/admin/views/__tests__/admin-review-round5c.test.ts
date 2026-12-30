/** Review round 5c (admin-accuracy.md): the web side. */
import { describe, expect, it } from 'vitest';
import type { FirmSummary } from '@lexdraft/types';
import { STATUS_NAMES, STATUS_ORDER, STATUS_TONE, parseStatuses, statusCounts } from '../FirmsView';
import { statsRange, statsWindowText } from '../ErrorLogView';
import { sinceText } from '../../analytics/NeedsAttention';

describe('Paid · plan not updated', () => {
  it('is a status chip and a ?status= filter of its own', () => {
    expect(STATUS_ORDER).toContain('payment_not_applied');
    expect(STATUS_NAMES.payment_not_applied).toBe('Paid · plan not updated');
    expect(STATUS_TONE.payment_not_applied).toBe('vermillion');
    expect(parseStatuses('payment_not_applied')).toEqual(['payment_not_applied']);
    const f = { customerStatus: 'payment_not_applied' } as FirmSummary;
    const counts = statusCounts([f]);
    expect(counts.payment_not_applied).toBe(1);
    expect(counts.plan_ended).toBe(0);
  });
});

describe('"Late since" reads time first', () => {
  const now = new Date('2026-12-30T04:00:00Z'); // 9:30 am IST
  it('today, older, and a day without a time', () => {
    expect(sinceText('2026-12-29T18:58:00Z', now)).toBe('12:28 am today');
    expect(sinceText('2026-12-29T10:40:00Z', now)).toBe('29 Dec, 4:10 pm');
    expect(sinceText('2026-12-30', now)).toBe('today');
  });
});

describe('Error log tiles follow ?hours=', () => {
  it('24 hours when the list is filtered, else 7 days', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    expect(statsRange(24, now)).toEqual({ since: '2026-12-29T10:00:00.000Z', until: '2026-12-30T10:00:00.000Z' });
    expect(statsRange(null, now).since).toBe('2026-12-23T10:00:00.000Z');
    expect(statsWindowText(24)).toEqual({ long: 'Last 24 hours', short: '24h' });
    expect(statsWindowText(null)).toEqual({ long: 'Last 7 days', short: '7d' });
    expect(statsWindowText(72)).toEqual({ long: 'Last 3 days', short: '3d' });
  });
});
