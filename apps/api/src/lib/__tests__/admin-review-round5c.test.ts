/** Review round 5c (admin-accuracy.md): "Paid · plan not updated" is one status, not Plan ended. */
import { describe, expect, it } from 'vitest';
import { FIRM_STATUS_LABELS, firmCustomerStatus, planRanOutDay, type FirmStatusInput } from '../firm-status';
import { plansEndedIn } from '../plans-ended';

const now = new Date('2026-12-30T06:00:00Z');
const day = 86_400_000;
// Paid a plan, but renews_at did not move forward (it passed): before 5c this read "Plan ended".
const stuck: FirmStatusInput = {
  internal: false, user_count: 1, status: 'active', plan_status: 'active', free_plan: false, complimentary: false,
  complimentary_until: null, complimentary_ended_at: null, complimentary_note: null,
  renews_at: new Date(now.getTime() - 3 * day), mrr_inr: 699, trial_ends_at: null, owner_onboarded_at: null,
  created_at: new Date(now.getTime() - 60 * day), payment_problem: false, payment_not_applied: true,
};

describe('payment_not_applied: paid, plan not updated', () => {
  it('has its own status and label', () => {
    expect(firmCustomerStatus(stuck, now)).toEqual({ status: 'payment_not_applied', label: 'Paid · plan not updated', until: null });
    expect(FIRM_STATUS_LABELS.payment_not_applied).toBe('Paid · plan not updated');
  });
  it('wins over the statuses the old rule fell into (plan ended, never paid, payment failed)', () => {
    expect(firmCustomerStatus({ ...stuck, renews_at: null, mrr_inr: 0 }, now).status).toBe('payment_not_applied');
    expect(firmCustomerStatus({ ...stuck, payment_problem: true }, now).status).toBe('payment_not_applied');
    expect(firmCustomerStatus({ ...stuck, user_count: 0 }, now).status).toBe('payment_not_applied');
  });
  it('internal stays internal; without the flag the same firm is Plan ended', () => {
    expect(firmCustomerStatus({ ...stuck, internal: true }, now).status).toBe('internal');
    expect(firmCustomerStatus({ ...stuck, payment_not_applied: false }, now).status).toBe('plan_ended');
  });
  it('is not counted as a plan that ran out (Billing "Ended, not renewed", step 6)', () => {
    expect(planRanOutDay(stuck, now)).toBeNull();
    expect(planRanOutDay({ ...stuck, payment_not_applied: false }, now)).toBe('2026-12-27');
    expect(plansEndedIn([stuck, { ...stuck, payment_not_applied: false }], null, null, now)).toBe(1);
  });
});
