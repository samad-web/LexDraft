/** Admin polish 2026-12-29: the Billing ledger shows ONE amount, incl. GST,
 *  whole rupees when there are no paise, with the ex-GST value under it. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

import { rowMoney, rupees } from '../BillingView';

describe('rupees', () => {
  it('whole rupees when there are no paise, two decimals otherwise', () => {
    expect(rupees(699)).toBe('₹699');
    expect(rupees(824.82)).toBe('₹824.82');
    expect(rupees(12087)).toBe('₹12,087');
    expect(rupees(null)).toBe('—');
  });
});

describe('rowMoney', () => {
  it('a payment: incl. GST, ex-GST on the second line', () => {
    expect(rowMoney({ status: 'paid', amountInr: 824.82, amountInclGstInr: 824.82, amountExGstInr: 699, amountExGstExact: true }))
      .toEqual({ main: '₹824.82', ex: '₹699 ex-GST', title: '₹824.82 incl. GST · ₹699 before GST' });
  });
  it('an old payment page row (stored ₹699 before GST) shows the same incl. GST amount as the payment', () => {
    expect(rowMoney({ status: 'checkout', amountInr: 699, amountInclGstInr: 824.82, amountExGstInr: 699, amountExGstExact: true }).main).toBe('₹824.82');
  });
  it('worked-out ex-GST says so in the tooltip', () => {
    expect(rowMoney({ status: 'paid', amountInr: 2004.82, amountInclGstInr: 2004.82, amountExGstInr: 1699, amountExGstExact: false }).title).toContain('worked out at 18%');
  });
  it('free account ₹0; nothing to charge: a dash', () => {
    expect(rowMoney({ status: 'free', amountInr: 0, amountInclGstInr: 0, amountExGstInr: 0 }).main).toBe('₹0');
    expect(rowMoney({ status: 'signup', amountInr: null, amountInclGstInr: null, amountExGstInr: null }).main).toBe('—');
  });
});

describe('billing dates (firm timeline, ledger)', () => {
  it('a date-only day (plan end) shows the day, never "5:30 am"', async () => {
    const { fmtWhen, fmtDay } = await import('../../billing-queries');
    expect(fmtWhen('2027-01-25')).toBe('25 Jan 2027');
    expect(fmtDay('2027-01-25')).toBe('25 Jan 2027');
    expect(fmtWhen('2026-12-29T14:58:00Z')).toBe('29 Dec 2026, 8:28 pm');
  });
});
