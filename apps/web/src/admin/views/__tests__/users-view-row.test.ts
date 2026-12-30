/** Admin UX review: the users table's plan text never says "ends -", and the
 *  line under the name is short (type · firm · city · Bar check). */
import { describe, expect, it, vi } from 'vitest';
import type { AdminUserSummary } from '@lexdraft/types';

vi.mock('@/store/auth', () => ({ useAuthStore: () => undefined }));
vi.mock('@/store/ui', () => ({ useUIStore: () => undefined }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));

import { activeLine, internalTitle, isFreeUser, lastActive, planLabel, rowSubLine, statusPill, usersPlanText } from '../UsersView';

describe('users table text', () => {
  it('trial without an end date: no "ends -"', () => {
    expect(planLabel({ freePlan: false, planStatus: 'trial', planTier: 'Solo', trialEndsAt: null } as never)).toBe('Solo trial');
    expect(planLabel({ freePlan: false, planStatus: 'trial', planTier: 'Solo', trialEndsAt: '2027-01-12T00:00:00Z' } as never)).toBe('Solo trial · ends 12 Jan 2027');
    expect(planLabel({ freePlan: true, planStatus: 'active', planTier: 'Solo', trialEndsAt: null } as never)).toBe('Free plan');
  });

  it('second line: type, firm (not the advocate\'s own "Adv. name" firm), city, Bar check', () => {
    const u = { name: 'Ananya Mehta', role: 'Firm Admin', accountType: 'advocate', firmName: 'Adv. Ananya Mehta', city: 'Bengaluru', state: 'Karnataka', barCouncil: 'KSBC', barVerificationStatus: 'verified' } as AdminUserSummary;
    expect(rowSubLine(u)).toBe('Advocate · Bengaluru · Bar verified');
    expect(rowSubLine({ ...u, firmName: 'Nair & Associates', accountType: null, role: 'Associate', barCouncil: null } as AdminUserSummary)).toBe('Associate · Nair & Associates · Bengaluru');
  });

  it('Plan column follows the firm status (fix round 2)', () => {
    const base = { freePlan: false, planStatus: 'active', planTier: 'Solo', trialEndsAt: null } as const;
    expect(usersPlanText({ ...base, firmStatus: 'paying', firmStatusLabel: 'Paying', planName: 'Advocate' } as never)).toBe('Advocate · Paying');
    expect(usersPlanText({ ...base, firmStatus: 'trial', firmStatusLabel: 'Trial (ends 7 Jan 2027)', planName: 'Chambers' } as never)).toBe('Chambers · Trial (ends 7 Jan 2027)');
    expect(usersPlanText({ ...base, firmStatus: 'free', firmStatusLabel: 'Free account · Partner account', planName: 'Advocate' } as never)).toBe('Free account · Partner account');
    expect(usersPlanText({ ...base, firmStatus: 'unpaid', firmStatusLabel: 'Never paid', planName: null } as never)).toBe('No plan picked · Never paid');
    expect(usersPlanText({ ...base, firmStatus: 'unpaid', firmStatusLabel: 'Never paid', planName: 'Advocate' } as never)).toBe('Advocate · Never paid');
    expect(usersPlanText({ ...base, firmStatus: 'past_due', firmStatusLabel: 'Payment failed', planName: 'Advocate' } as never)).toBe('Payment failed');
    // No "Solo trial" / "past due" wording once the firm status is there.
    expect(usersPlanText({ ...base, planStatus: 'trial', firmStatus: 'trial', firmStatusLabel: 'Trial (ends 7 Jan 2027)', planName: 'Advocate' } as never)).not.toContain('Solo trial');
    // Older API without a firm status: the old text.
    expect(usersPlanText({ ...base, planStatus: 'trial', firmStatus: undefined } as never)).toBe('Solo trial');
  });

  it('last active prefers the tracked time and reads as the India day', () => {
    expect(lastActive({ lastActiveAt: '2026-12-29T10:00:00Z', lastSeenAt: '2026-12-20T10:00:00Z' })).toBe('2026-12-29T10:00:00Z');
    expect(lastActive({ lastActiveAt: null, lastSeenAt: '2026-12-20T10:00:00Z' })).toBe('2026-12-20T10:00:00Z');
    // 29 Dec 20:00 UTC is 30 Dec in India.
    expect(activeLine({ lastActiveAt: '2026-12-29T20:00:00Z', lastSeenAt: null })).toBe('Active 30 Dec 2026');
    expect(activeLine({ lastActiveAt: null, lastSeenAt: null })).toBe('Not tracked before 29 Dec 2026');
  });

  it('free filter, status pill and internal tooltip', () => {
    expect(isFreeUser({ freePlan: false, firmStatus: 'free' })).toBe(true);
    expect(isFreeUser({ freePlan: true, firmStatus: 'free_launch' })).toBe(true);
    expect(isFreeUser({ freePlan: false, firmStatus: 'paying' })).toBe(false);
    expect(statusPill('active')).toBeNull();
    expect(statusPill('suspended')).toBe('Suspended');
    expect(internalTitle({ internalReason: 'company_email' })).toContain('company email');
  });
});

describe('Users plan column: no "—" in front of a status', () => {
  it('a firm with no plan picked reads "No plan picked · Never paid"', () => {
    const base = { freePlan: false, planStatus: null, planTier: null, trialEndsAt: null };
    expect(usersPlanText({ ...base, firmStatus: 'unpaid', firmStatusLabel: 'Never paid', planName: '—' } as never)).toBe('No plan picked · Never paid');
    expect(usersPlanText({ ...base, firmStatus: null } as never)).toBe('—');
  });
});
