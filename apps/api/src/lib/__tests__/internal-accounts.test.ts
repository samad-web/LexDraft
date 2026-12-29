// admin-accuracy.md: one rule for internal / test accounts, and FREE_NOW / PAID_NOW in code.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../../env';
import { internalLists, isInternalAccount, last10 } from '../internal-accounts';
import { isFreeNow, isPaidNow } from '../paid-now';

const saved = { billing: [...env.razorpay.testEmails], signupEmails: [...env.signupTestEmails], phones: [...env.signupTestPhones] };
beforeEach(() => {
  env.razorpay.testEmails.splice(0, Infinity, 'owner-test@difai.test');
  env.signupTestEmails.splice(0, Infinity, 'signup-test@difai.test');
  env.signupTestPhones.splice(0, Infinity, '+919800011111');
});
afterEach(() => {
  env.razorpay.testEmails.splice(0, Infinity, ...saved.billing);
  env.signupTestEmails.splice(0, Infinity, ...saved.signupEmails);
  env.signupTestPhones.splice(0, Infinity, ...saved.phones);
});

describe('internal / test account rule', () => {
  it('lists come from BILLING_TEST_EMAILS + SIGNUP_TEST_EMAILS and SIGNUP_TEST_PHONES (last 10 digits)', () => {
    expect(internalLists()).toEqual({ emails: ['owner-test@difai.test', 'signup-test@difai.test'], phones: ['9800011111'] });
    expect(last10('+91 98000-11111')).toBe('9800011111');
  });

  it.each([
    ['a superadmin', { isSuperadmin: true }],
    ['DifAi sales staff (sales_role, no firm)', { email: 'rep@example.test', salesRole: 'rep', firm: null }],
    ['a billing test email (any case)', { email: 'Owner-Test@DifAi.test' }],
    ['a sign-up test email', { email: 'signup-test@difai.test' }],
    ['a test phone typed with spaces', { phone: '98000 11111' }],
    ['a firm marked internal', { email: 'real@x.in', firm: { internal: true } }],
    ['a demo / sample firm', { email: 'real@x.in', firm: { isDemo: true } }],
    ['a firm with a superadmin member', { email: 'real@x.in', firm: { members: [{ isSuperadmin: true }] } }],
    ['a firm with a member on the test list', { email: 'real@x.in', firm: { members: [{ email: 'signup-test@difai.test' }] } }],
  ])('%s is internal', (_what, a) => {
    expect(isInternalAccount(a)).toBe(true);
  });

  it.each([
    ['a real advocate', { email: 'advocate@lawfirm.in', phone: '+919811122233' }],
    ['a free account given by DifAi (complimentary is not internal)', { email: 'free@x.in', firm: { internal: false, isDemo: false, members: [{ email: 'free@x.in' }] } }],
    ['no email or phone', {}],
  ])('%s is not internal', (_what, a) => {
    expect(isInternalAccount(a)).toBe(false);
  });

  it('empty test lists: only superadmin / marked / demo count', () => {
    expect(isInternalAccount({ email: 'owner-test@difai.test' }, { emails: [], phones: [] })).toBe(false);
    expect(isInternalAccount({ firm: { internal: true } }, { emails: [], phones: [] })).toBe(true);
  });
});

describe('FREE_NOW / PAID_NOW in code', () => {
  const now = new Date('2026-12-29T12:00:00Z');
  const later = new Date('2027-01-29T00:00:00Z');
  const earlier = new Date('2026-12-01T00:00:00Z');
  const free = { complimentary: true, status: 'active', complimentary_until: later, complimentary_ended_at: null };

  it('a running free account is free now', () => {
    expect(isFreeNow(free, now)).toBe(true);
    expect(isFreeNow({ ...free, complimentary_until: null }, now)).toBe(true);
  });
  it.each([
    ['its end date passed', { complimentary_until: earlier }],
    ['ended by hand', { complimentary_ended_at: earlier }],
    ['the firm is suspended', { status: 'suspended' }],
    ['not marked complimentary (a ₹0 or ₹1 test-code plan)', { complimentary: false }],
  ])('not free now when %s', (_w, patch) => {
    expect(isFreeNow({ ...free, ...patch }, now)).toBe(false);
  });

  const paid = { status: 'active', plan_status: 'active', free_plan: false, complimentary: false, renews_at: later, mrr_inr: 699 };
  it('paid now: active, running, real price; custom (Enterprise) plans count by their mrr', () => {
    expect(isPaidNow(paid, now)).toBe(true);
    expect(isPaidNow({ ...paid, mrr_inr: '25000' }, now)).toBe(true);
  });
  it.each([
    ['expired', { renews_at: earlier }],
    ['₹0', { mrr_inr: 0 }],
    ['free account', { complimentary: true }],
    ['free launch', { free_plan: true }],
    ['trial', { plan_status: 'trial' }],
    ['suspended', { status: 'suspended' }],
  ])('not paid now when %s', (_w, patch) => {
    expect(isPaidNow({ ...paid, ...patch }, now)).toBe(false);
  });
  it('free now and paid now never overlap', () => {
    expect(isPaidNow({ ...paid, complimentary: true }, now) && isFreeNow({ ...free }, now)).toBe(false);
  });
});
