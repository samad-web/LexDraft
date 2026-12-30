/** One honest status per firm (lib/firm-status, admin polish 2026-12-29). */
import { describe, expect, it } from 'vitest';
import { firmCustomerStatus, freeAccountLabel, type FirmStatusInput } from '../firm-status';
import { dateOnly, istDateOnly } from '../date-only';

const now = new Date('2026-12-30T06:00:00Z');
const day = 86_400_000;
const at = (ms: number) => new Date(now.getTime() + ms);
const base: FirmStatusInput = {
  internal: false, user_count: 1, status: 'active', plan_status: 'trial', free_plan: false, complimentary: false,
  complimentary_until: null, complimentary_ended_at: null, complimentary_note: null, renews_at: null, mrr_inr: 0,
  trial_ends_at: null, owner_onboarded_at: null, created_at: at(-40 * day), payment_problem: false,
};
const st = (p: Partial<FirmStatusInput>) => firmCustomerStatus({ ...base, ...p }, now);
const paying = { plan_status: 'active', mrr_inr: 699, renews_at: new Date('2027-01-25T00:00:00Z') };

describe('firm status', () => {
  it('paying: PAID_NOW, with the paid-until day', () => {
    expect(st(paying)).toEqual({ status: 'paying', label: 'Paying', until: '2027-01-25' });
  });
  it('free account, with a short note ("Partner account") and its last day in India', () => {
    const r = st({ plan_status: 'active', complimentary: true, complimentary_until: new Date('2027-06-27T16:58:30Z'), complimentary_note: 'Partner account' });
    expect(r).toEqual({ status: 'free', label: 'Free account · Partner account', until: '2027-06-27' });
    expect(st({ plan_status: 'active', complimentary: true, complimentary_note: 'Office bearer of the district bar association, Madurai' }).label).toBe('Free account');
  });
  it('a real trial shows its end day; once over, "Trial ended"', () => {
    expect(st({ trial_ends_at: at(9 * day) })).toMatchObject({ status: 'trial', label: 'Trial (ends 8 Jan 2027)' });
    expect(st({ trial_ends_at: at(-5 * day) })).toMatchObject({ status: 'trial_ended', label: 'Trial ended 25 Dec 2026' });
  });
  it('the 30-minute payment window after onboarding is not a trial: "Signed up, not paid"', () => {
    expect(st({ owner_onboarded_at: at(-10 * 60_000), trial_ends_at: at(20 * 60_000) }).status).toBe('unpaid');
    expect(st({ owner_onboarded_at: at(-3 * day), trial_ends_at: at(-3 * day + 30 * 60_000) }).status).toBe('unpaid');
    expect(st({}).status).toBe('unpaid');
  });
  it('payment failed / past due', () => {
    expect(st({ plan_status: 'past_due' }).status).toBe('past_due');
    expect(st({ plan_status: 'active', renews_at: at(-2 * day), mrr_inr: 699, payment_problem: true }).status).toBe('past_due');
  });
  it('ended plans and free accounts say so', () => {
    expect(st({ plan_status: 'active', mrr_inr: 699, renews_at: new Date('2026-12-17T00:00:00Z') })).toMatchObject({ status: 'plan_ended', label: 'Plan ended 17 Dec 2026' });
    expect(st({ plan_status: 'active', complimentary: false, complimentary_ended_at: new Date('2026-12-20T10:00:00Z') })).toMatchObject({ status: 'plan_ended', label: 'Free account ended 20 Dec 2026' });
    expect(st({ plan_status: 'cancelled' }).label).toBe('Cancelled');
  });
  it('free launch plan', () => {
    expect(st({ free_plan: true, trial_ends_at: new Date('2027-05-31T18:30:00Z') })).toMatchObject({ status: 'free_launch', until: '2027-06-01' });
  });
  it('internal, no users and suspended come first', () => {
    expect(st({ ...paying, internal: true }).status).toBe('internal');
    expect(st({ ...paying, user_count: 0 }).status).toBe('no_users');
    expect(st({ ...paying, status: 'suspended' }).status).toBe('suspended');
  });
  it('freeAccountLabel: note only when short', () => {
    expect(freeAccountLabel(' Partner  account ')).toBe('Free account · Partner account');
    expect(freeAccountLabel('x'.repeat(31))).toBe('Free account');
    expect(freeAccountLabel(null)).toBe('Free account');
  });
});

describe('date-only values', () => {
  it('a date column (UTC midnight) is its own day; a moment is its India day', () => {
    expect(dateOnly(new Date('2027-01-01T00:00:00Z'))).toBe('2027-01-01');
    expect(dateOnly('2027-01-01')).toBe('2027-01-01');
    expect(dateOnly(null)).toBeNull();
    expect(istDateOnly(new Date('2027-06-26T19:00:00Z'))).toBe('2027-06-27'); // 00:30 IST
    expect(istDateOnly(new Date('2027-06-27T18:29:59Z'))).toBe('2027-06-27'); // end of day IST
  });
});
