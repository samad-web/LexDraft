import { describe, expect, it } from 'vitest';
import type { AdminFirmPayments } from '@lexdraft/types';
import { signupRateText, trackingStartedNote } from '../../analytics/format';
import { endsToday } from '../../analytics/TrendChart';
import { istDayOf, istToday } from '../../ist-today';
import { paymentRowText } from '../Firm360Cards';
import { signupsByPlanText } from '../BillingView';
import { internalPaying, memberStatus, mrrText } from '../FirmDetailView';
import { internalNote } from '../AiUsageView';

type Ev = AdminFirmPayments['events'][number];
const ev = (over: Partial<Ev>): Ev => ({
  id: 'e1', kind: 'subscription_active', plan: 'advocate', cycle: 'monthly', provider: 'razorpay', providerRef: null,
  note: null, amountInr: 999, createdAt: '2026-12-29T20:00:00Z', ...over,
});

describe('signupRateText', () => {
  it('shows "—" when the period starts before visit tracking', () => {
    expect(signupRateText(12, 400, false)).toBe('—');
  });
  it('is tracked sign-ups per 100 visitors otherwise', () => {
    expect(signupRateText(3, 100, true)).toBe(signupRateText(3, 100, undefined));
    expect(signupRateText(3, 100, true)).toMatch(/^3(\.0)?/);
  });
  it('says when visit tracking started, as an India day', () => {
    // 29 Dec 20:00 UTC is 30 Dec in India.
    expect(trackingStartedNote('2026-12-29T20:00:00Z')).toBe('visit tracking started 30 Dec');
    expect(trackingStartedNote(null)).toBeNull();
  });
});

describe('istToday', () => {
  it('is the India day, not the UTC day, between 00:00 and 05:30 IST', () => {
    expect(istToday(new Date('2026-12-29T19:00:00Z'))).toBe('2026-12-30'); // 00:30 IST
    expect(istToday(new Date('2026-12-29T18:00:00Z'))).toBe('2026-12-29'); // 23:30 IST
    expect(istDayOf('2026-12-31T18:45:00Z')).toBe('2027-01-01');
  });
});

describe('endsToday (trend chart part day)', () => {
  it('marks the last point only when it is today in India', () => {
    expect(endsToday([{ date: '2026-12-29', value: 1 }, { date: '2026-12-30', value: 0 }], '2026-12-30')).toBe(true);
    expect(endsToday([{ date: '2026-12-29', value: 1 }], '2026-12-30')).toBe(false);
    expect(endsToday([], '2026-12-30')).toBe(false);
  });
});

describe('paymentRowText', () => {
  it('uses the API labels when present', () => {
    const r = paymentRowText(ev({ label: 'Paid · plan started', planLabel: 'Advocate · monthly', amountInclGstInr: 1178.82, isPayment: true, paidVia: 'Razorpay' }));
    expect(r).toMatchObject({ event: 'Paid · plan started', plan: 'Advocate · monthly', amount: '₹1,178.82', paidVia: 'Razorpay', note: null });
  });
  it('shows Paid via only on payment rows and puts a free account note under the event', () => {
    const r = paymentRowText(ev({ kind: 'complimentary_granted', label: 'Free account given', isPayment: false, provider: 'manual', amountInr: null, amountInclGstInr: null, note: 'Launch partner' }));
    expect(r.paidVia).toBe('—');
    expect(r.amount).toBe('—');
    expect(r.note).toBe('Launch partner');
  });
  it('falls back to the raw fields for older API builds', () => {
    const r = paymentRowText(ev({ kind: 'checkout_opened', provider: 'razorpay', amountInr: null }));
    expect(r.event).toBe('Checkout opened');
    expect(r.plan).toBe('advocate · monthly');
    expect(r.paidVia).toBe('—');
    expect(paymentRowText(ev({})).paidVia).toBe('Razorpay');
  });
});

describe('signupsByPlanText', () => {
  it('names "no plan" in plain words and lists plans by count', () => {
    const t = signupsByPlanText({ none: 12, advocate: 6 })!;
    expect(t).toContain('No plan picked yet 12');
    expect(t).not.toMatch(/\bnone\b/);
    expect(t.indexOf('No plan picked yet')).toBeLessThan(t.toLowerCase().indexOf('advocate'));
  });
});

describe('firm page MRR', () => {
  const plan = { mrrInr: 999 } as Parameters<typeof mrrText>[0]['plan'];
  it('says an internal paying firm is left out of totals', () => {
    expect(internalPaying({ internal: true, payingNow: true })).toBe(true);
    expect(mrrText({ internal: true, payingNow: true, plan }, 'paying')).toBe('₹999 a month: left out of totals (internal)');
  });
  it('reads normally for a paying firm and "None" otherwise', () => {
    expect(mrrText({ internal: false, payingNow: true, plan }, 'paying')).toBe('₹999 a month, ex-GST');
    expect(mrrText({ internal: false, payingNow: false, plan }, 'trial')).toBe('None (not paying now)');
  });
  it('capitalises member status', () => {
    expect(memberStatus('active')).toBe('Active');
    expect(memberStatus('')).toBe('—');
  });
});

describe('AI usage internal note', () => {
  it('reports what was left out', () => {
    expect(internalNote({ includeInternal: true } as never, true)).toContain('in every number');
    expect(internalNote({ internalLeftOut: { totalTokens: 0 } } as never, false)).toContain('no internal');
    expect(internalNote({ internalLeftOut: { totalTokens: 1_500_000, estCostInr: 120 } } as never, false)).toContain('left out');
  });
});
