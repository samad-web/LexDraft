// Court Mode saving waits for the Terms and setup screens (error log
// 2026-12-29: a free account fetched /dashboard/today and /limitations behind
// the Terms screen and got 403 terms_required on every app open).
import { describe, expect, it } from 'vitest';
import type { User } from '@lexdraft/types';
import { canUseApp } from '../court/auto-prepare';

const user = (extra: Partial<User> = {}): User => ({
  id: 'u1', name: 'Adv. Test', email: 't@example.com', role: 'Solo Advocate', isSuperadmin: false, firm: 'Test', plan: 'advocate', ...extra,
} as User);

describe('court saving: canUseApp', () => {
  it('waits while the Terms are not agreed', () => {
    expect(canUseApp({ user: user({ needsTermsAcceptance: true }), actAs: null })).toBe(false);
  });
  it('waits while setup is not finished', () => {
    expect(canUseApp({ user: user({ needsOnboarding: true }), actAs: null })).toBe(false);
  });
  it('runs once both are done', () => {
    expect(canUseApp({ user: user(), actAs: null })).toBe(true);
  });
  it('sales staff: never (no cases, /sales only)', () => {
    expect(canUseApp({ user: user({ salesRole: 'rep' }), actAs: null })).toBe(false);
  });
  it('signed out: no', () => {
    expect(canUseApp({ user: null, actAs: null })).toBe(false);
  });
  it('superadmin and an admin acting as a user pass (the server lets them through)', () => {
    expect(canUseApp({ user: user({ isSuperadmin: true, needsTermsAcceptance: true }), actAs: null })).toBe(true);
    expect(canUseApp({ user: user({ needsOnboarding: true }), actAs: { adminId: 'a', adminEmail: 'a@example.com' } })).toBe(true);
  });
});
