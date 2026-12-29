import type { FirmSummary } from '@lexdraft/types';

/** Why a firm is internal / test (left out of every admin number), in words. */
export const INTERNAL_REASON: Record<NonNullable<FirmSummary['internalReason']>, string> = {
  marked: 'Marked internal / test on the firm page',
  demo: 'Demo / sample firm',
  superadmin: 'Has a DifAi superadmin member',
  test_list: 'A member is on the test email / phone list',
};
