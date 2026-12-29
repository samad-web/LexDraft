// One answer to "which plan is this account on?", for the Plan & billing page
// and the iPhone More tab header (they disagreed: "Free" vs "Solo plan",
// iPhone check 2026-12-30). The More header used the raw plan tier ("Solo"),
// which is also the tier of free and pre-pricing-v5 accounts.
import type { BillingPlanId, BillingStateResponse, PaidPlanId } from '@lexdraft/types';
import { PLAN_NAME } from '@/components/PlanCards';

const PAID_IDS: readonly BillingPlanId[] = ['advocate', 'chambers', 'law_firm'];
export const isPaidId = (id: BillingPlanId | null | undefined): id is PaidPlanId => !!id && PAID_IDS.includes(id);

/** The plan the account is on, in the same ids the plan cards use. */
export function currentPlanId(c: BillingStateResponse['current']): BillingPlanId | null {
  if (c.freePlan) return 'free';
  if (isPaidId(c.selectedPlan)) return c.selectedPlan;
  // Custom (Enterprise) firms and accounts from before pricing v5.
  if (c.selectedPlan === 'enterprise' || c.planTier === 'Firm') return 'enterprise';
  if (c.planTier === 'Solo') return c.subscribed ? 'solo' : 'free';
  if (c.planTier === 'Practice') return 'practice';
  return null;
}

/** "Advocate", "Free", "Enterprise"…; null when unknown. */
export function currentPlanName(c: BillingStateResponse['current'] | null | undefined): string | null {
  if (!c) return null;
  const id = currentPlanId(c);
  return id ? PLAN_NAME[id] ?? id : null;
}
