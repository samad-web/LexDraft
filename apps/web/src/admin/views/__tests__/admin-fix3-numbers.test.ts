// admin-accuracy.md "Fix round 3" (web side): unmark reads as unmark, real money only,
// day-only last active, one chip scope, billing chips = rows, the call list's off-list leads.
import { describe, expect, it } from 'vitest';
import type { FirmSummary } from '@lexdraft/types';
import { auditActionLabel } from '../audit-format';
import { internalMarkedText, paidInTotalText, testPaymentsNote } from '../FirmDetailView';
import { ACTIVITY_TRACKING_SINCE, activityTrackingNote, fmtLastActive } from '../../dates';
import { billingParams, signupsByPlanText } from '../BillingView';
import { chipCounts } from '../FirmsView';
import { offListText } from '../../analytics/CallList';
import { derivedNote } from '../FirmBillingTimelineCard';

describe('P1: an unmark is not logged as a mark', () => {
  it.each([
    ['firm.internal', true, 'Marked internal / test'],
    ['firm.internal', false, 'Removed internal / test mark'],
    ['lead.internal', true, 'Lead marked internal / test'],
    ['lead.internal', false, 'Lead: removed internal / test mark'],
    ['demo.internal', true, 'Demo booking marked internal / test'],
    ['demo.internal', false, 'Demo booking: removed internal / test mark'],
  ])('%s internal=%s → %s', (action, internal, label) => {
    expect(auditActionLabel(action, { internal, before: !internal })).toBe(label);
  });
  it('without a payload it keeps the old label; other actions ignore the payload', () => {
    expect(auditActionLabel('firm.internal')).toBe('Marked internal / test');
    expect(auditActionLabel('firm.delete', { internal: false })).toBe('Firm deleted');
  });
});

describe('D4: "Paid in total" says what test money was left out', () => {
  it('a ₹1 test payment is named, not added', () => {
    expect(testPaymentsNote({ count: 1, totalInr: 1 })).toBe('₹1 test payment not counted');
    expect(testPaymentsNote({ count: 2, totalInr: 2 })).toBe('2 test payments (₹2) not counted');
    expect(testPaymentsNote({ count: 0, totalInr: 0 })).toBeNull();
    expect(paidInTotalText({ paidTotalExGstInr: 0, invoices: 0, testPaymentsLeftOut: { count: 1, totalInr: 1 } }))
      .toBe('Nothing yet · ₹1 test payment not counted');
    expect(paidInTotalText({ paidTotalExGstInr: 699, invoices: 1, testPaymentsLeftOut: { count: 1, totalInr: 1 } }))
      .toBe('₹699 ex-GST · 1 GST invoice · ₹1 test payment not counted');
    expect(paidInTotalText({ paidTotalExGstInr: 699, invoices: 1 })).toBe('₹699 ex-GST · 1 GST invoice');
  });
});

describe('P6: a day-only last active shows the date only', () => {
  it('never "12:00 am" for an active-day record', () => {
    expect(fmtLastActive('2026-12-24T18:30:00.000Z', true)).toBe('25 Dec 2026');
    expect(fmtLastActive('2026-12-25T09:15:00.000Z', false)).toMatch(/^25 Dec 2026, 2:45\s?pm$/i);
    expect(fmtLastActive(null, false)).toBe('Not tracked before 29 Dec 2026');
  });
  it('one "tracking started" date everywhere', () => {
    expect(ACTIVITY_TRACKING_SINCE).toBe('2026-12-29');
    expect(activityTrackingNote()).toBe('Activity tracking started 29 Dec 2026; earlier days use AI use only.');
  });
});

describe('P12: who marked a firm internal, in plain words', () => {
  it('names the person and the time', () => {
    expect(internalMarkedText({ internalMarked: true, internalMarkedBy: 'Owner ABC', internalMarkedAt: '2026-12-29T10:40:00Z' }))
      .toMatch(/^Marked internal by Owner ABC on 29 Dec 2026, 4:10\s?pm\.$/i);
    expect(internalMarkedText({ internalMarked: false, internalMarkedBy: 'Owner ABC' })).toBeNull();
    expect(internalMarkedText({ internalMarked: true })).toBeNull();
  });
  it('the timeline says a line was worked out, in plain words', () => {
    expect(derivedNote('signed_up')).toBe('the day the account was made (no sign-up step was recorded)');
    expect(derivedNote('next')).not.toMatch(/from the plan dates/);
  });
});

describe('D1 / P2 / P8: Billing', () => {
  it('the footer N is the sum of the ledger split (the Sign-ups chip)', () => {
    expect(signupsByPlanText({ none: 2, advocate: 1 })).toBe('Plans picked by the 3 sign-ups in this period: No plan picked yet 2 · Advocate 1');
  });
  it('reads ?focus= and ?status= from the address bar, ignoring unknown values', () => {
    expect(billingParams(new URLSearchParams('focus=payment_problems'))).toEqual({ focus: 'payment_problems', status: 'all' });
    expect(billingParams(new URLSearchParams('focus=plans_ending&status=checkout'))).toEqual({ focus: 'plans_ending', status: 'checkout' });
    expect(billingParams(new URLSearchParams('focus=nope&status=bogus'))).toEqual({ focus: null, status: 'all' });
  });
});

describe('P10: every Firms chip uses the same scope', () => {
  const firm = (customerStatus: FirmSummary['customerStatus']) => ({ customerStatus } as FirmSummary);
  it('"All" is the filtered scope (internal hidden), the status chips are its parts', () => {
    const base = [firm('unpaid'), firm('unpaid'), firm('trial'), firm('internal'), firm('no_users')];
    const c = chipCounts(base, true);
    expect(c.all).toBe(4);
    expect(c.byStatus.unpaid + c.byStatus.trial + c.byStatus.no_users).toBe(c.all);
    expect(c.noUsers).toBe(1);
    expect(chipCounts(base, false).all).toBe(5);
  });
});

describe('D2: the call list explains a different "not contacted" count', () => {
  it('only when the numbers differ', () => {
    expect(offListText({ uncontacted: 16, uncontactedLeads: 16 })).toBeNull();
    expect(offListText({ uncontacted: 3 })).toBeNull();
    expect(offListText({ uncontacted: 15, uncontactedLeads: 16, uncontactedOffList: { demoNoSignup: 1, noSignup: 0, signedUpNotListed: 0 } }))
      .toBe('15 of the 16 leads nobody has contacted signed up and are on this list; 1 booked a demo without signing up');
  });
});
