/** Review round 5d (admin-accuracy.md): "Now on" for a paid-but-not-updated firm, and the code copy of the contact rule. */
import { describe, expect, it } from 'vitest';
import { nowOn } from '../../services/admin-billing.service';
import { isPersonContactActivity } from '../sales/person-contact';

const now = new Date('2026-12-30T06:00:00Z');
const base = {
  selected_plan: 'advocate', custom_plan_name: null, plan_status: 'active', free_plan: false, complimentary: false,
  complimentary_until: null, renews_at: new Date('2026-12-23T00:00:00Z'), mrr_inr: 699,
};

describe('"Now on" for a firm that paid but whose plan was not updated', () => {
  it('reads "Paid · plan not updated", never "ended"', () => {
    expect(nowOn({ ...base, payment_not_applied: true }, now)).toMatch(/· Paid · plan not updated$/);
    expect(nowOn({ ...base, payment_not_applied: false }, now)).toMatch(/· ended 23 Dec 2026$/);
  });
  it('a free account still reads as a free account', () => {
    expect(nowOn({ ...base, complimentary: true, payment_not_applied: false }, now)).toBe('Free account (no end date)');
  });
});

describe('contact rule in code: a stage move a person undid is not contact', () => {
  it('undoneByPerson', () => {
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage New → Qualified', userId: 'u1' })).toBe(true);
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage New → Qualified', userId: 'u1', undoneByPerson: true })).toBe(false);
  });
});
