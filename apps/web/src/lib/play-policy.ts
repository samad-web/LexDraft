import { isNativeApp } from './google';

/**
 * Google Play Payments policy (build-docs/features/play-sign-in-only.md).
 * The Android app is sign-in only: no sign-up, no prices, no buy / pay /
 * upgrade / renew buttons, and no text pointing to paying elsewhere. Every
 * native-only line the app shows in place of a purchase prompt lives here.
 */
export const NATIVE_COPY = {
  welcome: 'Sign in with your DifAi account.',
  // Social sign-in with no DifAi account behind it (App Store 3.1.1: no
  // sign-up, no "go to the website" in the app; owner 2026-12-29).
  noGoogleAccount: 'No DifAi account uses this Google account. Sign in with the email your DifAi account uses.',
  noAppleAccount: 'No DifAi account uses this Apple ID. Sign in with the email your DifAi account uses.',
  googleLinkRequired: 'This email already has a DifAi password. Sign in with your password once, and Google will be linked.',
  appleLinkRequired: 'This email already has a DifAi password. Sign in with your password once, and your Apple ID will be linked.',
  appleLinkAfterSignIn: 'After you sign in, Sign in with Apple will work for this account too.',
  googleLinkAfterSignIn: 'After you sign in, Sign in with Google will work for this account too.',
  noEmailAccount: 'No DifAi account uses this email.',
  setupIncomplete: 'Your account setup isn’t complete.',
  planInactive: 'Your plan isn’t active.',
  seatsFull: 'All seats on your plan are in use.',
  storageFull: 'Your storage is full. Delete some files to keep uploading.',
  creditsShort: 'Not enough credits left to unlock this draft.',
  noCredits: 'No AI credits yet.',
  draftLocked: 'Part of this draft is still locked, so it can’t be saved, signed or filed yet.',
  munshiOnly: 'Only a Munshi can be added on your plan.',
  featureLocked: (feature: string) => `${feature} isn’t included in your plan.`,
} as const;

/** Server error codes whose message names a purchase ("renew", "upgrade",
 *  "create your account"); the app shows the neutral line instead. */
const BY_CODE: Record<string, string> = {
  account_not_found: NATIVE_COPY.noEmailAccount,
  plan_cancelled: NATIVE_COPY.planInactive,
  plan_past_due: NATIVE_COPY.planInactive,
  plan_expired: NATIVE_COPY.planInactive,
  plan_inactive: NATIVE_COPY.planInactive,
  trial_expired: NATIVE_COPY.planInactive,
  onboarding_required: NATIVE_COPY.setupIncomplete,
  plan_required: NATIVE_COPY.planInactive,
  seat_cap_exceeded: NATIVE_COPY.seatsFull,
  storage_full: NATIVE_COPY.storageFull,
  // "Unlock it from Plan & Billing" / "Choose Associates to add advocates"
  // name a purchase the app can't offer (App Store 3.1.1).
  draft_locked: NATIVE_COPY.draftLocked,
  munshi_only: NATIVE_COPY.munshiOnly,
};

/** The neutral message for this error code in the Android app; null on the website. */
export function nativeErrorCopy(code: string | null | undefined): string | null {
  return code && isNativeApp() ? BY_CODE[code] ?? null : null;
}

/** The Play Store listing. Linked only on the website (never in the app). */
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=in.sirahdigital.difai';
