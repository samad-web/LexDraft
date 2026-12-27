import { afterEach, describe, expect, it, vi } from 'vitest';

// The iPhone app signs in with email + password only (App Store guideline 4.8):
// no Google on iOS, Google unchanged on Android and the website.
const env = vi.hoisted(() => ({ platform: 'web' }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => env.platform !== 'web' },
  };
});

import { googleSignInAvailable, isIOSApp } from '../google';

afterEach(() => { env.platform = 'web'; });

describe('Google sign-in per platform', () => {
  it.each([
    ['web', true],
    ['android', true],
    ['ios', false],
  ])('%s: Google offered = %s', (platform, offered) => {
    env.platform = platform;
    expect(isIOSApp()).toBe(platform === 'ios');
    // Needs a client id configured; skip the Google half if this build has none.
    if (import.meta.env.VITE_GOOGLE_CLIENT_ID) expect(googleSignInAvailable()).toBe(offered);
    else expect(googleSignInAvailable()).toBe(false);
  });
});
