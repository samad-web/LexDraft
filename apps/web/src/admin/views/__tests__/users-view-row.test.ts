/** Admin UX review: the users table's plan text never says "ends -", and the
 *  line under the name is short (type · firm · city · Bar check). */
import { describe, expect, it, vi } from 'vitest';
import type { AdminUserSummary } from '@lexdraft/types';

vi.mock('@/store/auth', () => ({ useAuthStore: () => undefined }));
vi.mock('@/store/ui', () => ({ useUIStore: () => undefined }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));

import { planLabel, rowSubLine } from '../UsersView';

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
});
