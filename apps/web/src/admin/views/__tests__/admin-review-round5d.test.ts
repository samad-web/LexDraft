/** Review round 5d (admin-accuracy.md): ?focus=payment_not_applied opens the same list. */
import { describe, expect, it } from 'vitest';
import { billingParams } from '../BillingView';

describe('Billing ?focus=', () => {
  it('the firm status key opens the "Paid · plan not updated" list', () => {
    expect(billingParams(new URLSearchParams('focus=payment_not_applied')).focus).toBe('payment_not_reflected');
    expect(billingParams(new URLSearchParams('focus=payment_not_reflected')).focus).toBe('payment_not_reflected');
    expect(billingParams(new URLSearchParams('focus=nope')).focus).toBeNull();
  });
});
