/**
 * What the installed native binary can do.
 *
 * The iPhone app downloads new web code from difai.in by itself
 * (lib/app-update.ts), so web code deployed today also runs inside OLDER App
 * Store binaries. Anything that needs native config added in a later build
 * must check the binary first. Today that is social sign-in on iOS:
 *   - Sign in with Apple needs the `com.apple.developer.applesignin`
 *     entitlement and `SocialLogin.providers.apple = true` in the bundled
 *     capacitor.config.json;
 *   - Google needs the reversed iOS client id as a URL scheme in Info.plist
 *     (GoogleSignIn throws, i.e. the app crashes, without it).
 * Build 3 (1.0, live 2026-12-29) has none of these; build 4 (1.0.1) is the
 * first that does. Build number = CFBundleVersion = App.getInfo().build.
 *
 * Unknown (not yet read, or the read failed) counts as "no".
 */
import { Capacitor } from '@capacitor/core';

/** First iOS build (CFBundleVersion) with Apple + Google sign-in support. */
export const IOS_SOCIAL_LOGIN_MIN_BUILD = 4;

let cached: boolean | null = null;
let pending: Promise<boolean> | null = null;

/** iPhone app whose binary is new enough for Apple / Google sign-in. */
export function iosBinarySupportsSocialLogin(): Promise<boolean> {
  if (cached !== null) return Promise.resolve(cached);
  if (Capacitor.getPlatform() !== 'ios') return Promise.resolve((cached = false));
  if (!pending) {
    pending = import('@capacitor/app')
      .then(({ App }) => App.getInfo())
      .then((info) => {
        const build = Number.parseInt(String(info.build ?? ''), 10);
        cached = Number.isFinite(build) && build >= IOS_SOCIAL_LOGIN_MIN_BUILD;
        return cached;
      })
      .catch(() => {
        pending = null; // try again next time; "no" meanwhile
        return false;
      });
  }
  return pending;
}

/** Last known answer without waiting (false while unknown). */
export function iosBinarySupportsSocialLoginSync(): boolean {
  return cached === true;
}

/** Test hook. */
export function resetNativeCapsCache(): void {
  cached = null;
  pending = null;
}
