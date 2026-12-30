/** admin-accuracy.md part 2: one honest status per firm (Firms list), date-only
 *  days, the short call list, the free-account label and lead value words. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { FirmSummary, UnpaidSignup } from '@lexdraft/types';
import { FirmStatusBadge, matchesSearch, parseStatuses, signedUpWithin, statusCounts, statusOf } from '../FirmsView';
import { stageValueText } from '../sales/SalesBoardView';
import { freeAccountLabel } from '../../free-account';
import { fmtAdminDay, fmtWhenDay, isDateOnly } from '../../dates';
import { fmtWhen } from '../../analytics/format';
import { fmtWhen as billingWhen } from '../../billing-queries';
import { CallList } from '../../analytics/CallList';
import { itemMeta } from '../../analytics/NeedsAttention';

const firm = (o: Partial<FirmSummary>): FirmSummary => ({
  id: 'f-0001', name: 'Acme Chambers', seats: 1, seatsUsed: 1, caseCount: 0, status: 'active', aiPaused: false, creditsLeft: 0,
  planName: 'Advocate', createdAt: '2026-12-01T00:00:00Z',
  plan: { tier: 'Solo', status: 'active', mrrInr: 699, renewsAt: '2027-01-01', creditAllowance: null },
  payingNow: true,
  ...o,
} as FirmSummary);

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('firm status on the Firms list', () => {
  it('uses the API status when it is there', () => {
    expect(statusOf(firm({ customerStatus: 'trial', payingNow: false }))).toBe('trial');
    expect(statusOf(firm({ customerStatus: 'no_users' }))).toBe('no_users');
  });
  it('falls back sensibly for an older API build', () => {
    expect(statusOf(firm({}))).toBe('paying');
    expect(statusOf(firm({ internal: true }))).toBe('internal');
    expect(statusOf(firm({ status: 'suspended' }))).toBe('suspended');
    expect(statusOf(firm({ payingNow: false, plan: { tier: 'Solo', status: 'trial', mrrInr: 0, renewsAt: null, creditAllowance: null } }))).toBe('unpaid');
  });
  it('counts one status per firm for the chips', () => {
    const c = statusCounts([
      firm({ customerStatus: 'paying' }), firm({ customerStatus: 'paying' }),
      firm({ customerStatus: 'free' }), firm({ customerStatus: 'no_users' }),
    ]);
    expect(c.paying).toBe(2);
    expect(c.free).toBe(1);
    expect(c.no_users).toBe(1);
    expect(c.trial).toBe(0);
    expect(Object.values(c).reduce((a, b) => a + b, 0)).toBe(4);
  });
  it('search matches firm, owner name, email and phone digits', () => {
    const f = firm({ ownerName: 'Priya Rao', ownerEmail: 'priya@example.test', ownerPhone: '+91 98765 43210' });
    expect(matchesSearch(f, '')).toBe(true);
    expect(matchesSearch(f, 'acme')).toBe(true);
    expect(matchesSearch(f, 'PRIYA')).toBe(true);
    expect(matchesSearch(f, 'example.test')).toBe(true);
    expect(matchesSearch(f, '98765 43210')).toBe(true);
    expect(matchesSearch(f, '43')).toBe(false); // too few digits to be a phone search
    expect(matchesSearch(f, 'sharma')).toBe(false);
  });
  it('the badge shows the API label, e.g. a partner free account', () => {
    const html = renderToStaticMarkup(<FirmStatusBadge f={firm({ customerStatus: 'free', customerStatusLabel: 'Free account · Partner account' })} />);
    expect(text(html)).toBe('Free account · Partner account');
    expect(text(renderToStaticMarkup(<FirmStatusBadge f={firm({ customerStatus: 'unpaid' })} />))).toBe('Never paid');
  });
});

describe('free account label', () => {
  it('adds a short note, leaves out a long one', () => {
    expect(freeAccountLabel('Partner account')).toBe('Free account · Partner account');
    expect(freeAccountLabel('  ')).toBe('Free account');
    expect(freeAccountLabel(null)).toBe('Free account');
    expect(freeAccountLabel('Given at the Bar Council meet for helping with the beta')).toBe('Free account');
  });
});

describe('date-only fields never show a time', () => {
  it('a plan end day "2027-01-01" is that day, with no 5:30 am', () => {
    expect(isDateOnly('2027-01-01')).toBe(true);
    expect(isDateOnly('2027-01-01T00:00:00Z')).toBe(false);
    expect(fmtAdminDay('2027-01-01')).toBe('1 Jan 2027');
    expect(billingWhen('2027-01-01')).toBe('1 Jan 2027');
    expect(billingWhen('2027-01-01')).not.toMatch(/am|pm/);
  });
  it('a timestamp still shows its India day', () => {
    expect(fmtAdminDay('2026-12-29T19:00:00Z')).toBe('30 Dec 2026');
  });
  it('relative day words for a date-only value', () => {
    const now = new Date('2026-12-30T06:00:00Z');
    expect(fmtWhenDay('2026-12-30', now)).toBe('Today');
    expect(fmtWhenDay('2026-12-31', now)).toBe('Tomorrow');
    expect(fmtWhenDay('2026-12-29', now)).toBe('Yesterday');
    expect(fmtWhenDay('2026-12-04', now)).toBe('4 Dec');
    expect(fmtWhenDay('2028-01-04', now)).toBe('4 Jan 2028');
    expect(fmtWhen('2026-12-31', now)).toBe('Tomorrow');
  });
});

describe('to-do item line', () => {
  it('"free until 1 Jun 2027" reads as one phrase, with no time', () => {
    expect(itemMeta({ detail: 'Advocate · free until', at: '2027-06-01' })).toBe('Advocate · free until 1 Jun 2027');
    expect(itemMeta({ detail: 'Advocate', at: null })).toBe('Advocate');
  });

  it('dates are short enough for a card line', () => {
    const now = new Date('2026-12-30T06:00:00Z'); // 11:30 am IST
    expect(itemMeta({ detail: 'Demo', at: '2026-12-30T10:00:00Z' }, now)).toBe('Demo · Today 3:30 pm');
    expect(itemMeta({ detail: 'Lead', at: '2026-12-29T05:00:00Z' }, now)).toBe('Lead · Yesterday');
    expect(itemMeta({ detail: 'Lead', at: '2026-12-26T05:00:00Z' }, now)).toBe('Lead · 26 Dec');
  });
});

describe('Firms list filters from the Overview', () => {
  it('?status= takes several statuses; ?days= keeps recent sign-ups', () => {
    expect(parseStatuses('unpaid,trial,trial_ended,past_due')).toEqual(['unpaid', 'trial', 'trial_ended', 'past_due']);
    expect(parseStatuses('paying')).toEqual(['paying']);
    expect(parseStatuses('nonsense,trial')).toEqual(['trial']);
    expect(parseStatuses(null)).toEqual([]);
    const now = new Date('2026-12-30T06:00:00Z');
    expect(signedUpWithin(firm({ createdAt: '2026-11-01T00:00:00Z' }), 90, now.getTime())).toBe(true);
    expect(signedUpWithin(firm({ createdAt: '2026-09-01T00:00:00Z' }), 90, now.getTime())).toBe(false);
  });
});

describe('call list on the Overview: newest 5', () => {
  const people = (n: number): UnpaidSignup[] => Array.from({ length: n }, (_, i) => ({
    userId: `u${i}`, firmId: `f${i}`, name: `Person ${i}`, email: `p${i}@example.test`, phone: null, planPicked: null,
    checkoutStarted: false, signedUpAt: '2026-12-29T10:00:00Z', daysSince: 1, leadId: null, lastContactAt: null,
  }));
  const render = (n: number, total = n) => text(renderToStaticMarkup(
    <MemoryRouter><CallList data={{ total, uncontacted: total, items: people(n) }} limit={5} /></MemoryRouter>,
  ));
  it('shows 5 rows and "See all N" when there are more', () => {
    const t = render(8);
    expect(t).toContain('Person 4');
    expect(t).not.toContain('Person 5');
    expect(t).toContain('See all 8');
    expect(t).toContain('Showing 5 of 8');
  });
  it('no button when 5 or fewer', () => {
    const t = render(3);
    expect(t).toContain('Person 2');
    expect(t).not.toContain('See all');
  });
});

describe('lead values are not revenue', () => {
  it('names each stage value honestly', () => {
    expect(stageValueText('LOST', '₹1,398')).toBe('₹1,398 a month lost potential value');
    expect(stageValueText('WON', '₹699')).toBe('₹699 a month in lead values');
    expect(stageValueText('NEW', '₹699')).toBe('₹699 a month expected value');
  });
});

describe('firm page: Paid in total', () => {
  it('never "Nothing yet" next to a real payment', async () => {
    const { paidInTotalText } = await import('../FirmDetailView');
    expect(paidInTotalText({ paidTotalExGstInr: 699, invoices: 1 })).toBe('₹699 ex-GST · 1 GST invoice');
    expect(paidInTotalText({ paidTotalExGstInr: 0, invoices: 0, paymentsWithoutInvoice: 0 })).toBe('Nothing yet');
    expect(paidInTotalText({ paidTotalExGstInr: 0, invoices: 0, paymentsWithoutInvoice: 1 })).toBe('1 payment without a GST invoice (see Payments & invoices)');
    expect(paidInTotalText({ paidTotalExGstInr: 1398, invoices: 2, paymentsWithoutInvoice: 2 })).toBe('₹1,398 ex-GST · 2 GST invoices · 2 payments without a GST invoice (see Payments & invoices)');
  });
});
