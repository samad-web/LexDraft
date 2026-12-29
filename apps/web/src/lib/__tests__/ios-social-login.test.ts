import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// iPhone sign-in (owner 2026-12-29): Sign in with Apple + Google, but only on
// binaries that carry the native setup (build 4+, lib/native-caps.ts). The
// installed build 3 runs the same downloaded web code and must stay
// email-only (Google there would crash: no URL scheme; Apple: no entitlement).
// Google unchanged on Android and the website.
const env = vi.hoisted(() => ({ platform: 'web', build: '4' as string | null }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => env.platform !== 'web' },
  };
});
vi.mock('@capacitor/app', () => ({
  App: {
    getInfo: vi.fn(async () => {
      if (env.build === null) throw new Error('not implemented');
      return { name: 'DifAi', id: 'in.sirahdigital.difai', build: env.build, version: '1.0.1' };
    }),
  },
}));

const social = vi.hoisted(() => ({
  initialize: vi.fn(async () => undefined),
  login: vi.fn(async (_o: { provider: string; options: Record<string, unknown> }) => ({ provider: 'apple', result: { idToken: 'apple.id.token' } })),
}));
vi.mock('@capgo/capacitor-social-login', () => ({ SocialLogin: social }));

async function load() {
  vi.resetModules();
  const caps = await import('../native-caps');
  const google = await import('../google');
  const apple = await import('../apple');
  return { caps, google, apple };
}

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'web-client.apps.googleusercontent.com');
  vi.stubEnv('VITE_GOOGLE_IOS_CLIENT_ID', 'ios-client.apps.googleusercontent.com');
});
afterEach(() => {
  env.platform = 'web';
  env.build = '4';
  vi.unstubAllEnvs();
});

describe('binary gate (iosBinarySupportsSocialLogin)', () => {
  it.each([
    ['ios', '3', false],
    ['ios', '4', true],
    ['ios', '12', true],
    ['ios', 'abc', false],
    ['ios', null, false], // getInfo failed: unknown counts as "no"
    ['android', '40', false],
    ['web', '4', false],
  ] as const)('%s build %s -> %s', async (platform, build, expected) => {
    env.platform = platform;
    env.build = build;
    const { caps } = await load();
    expect(caps.iosBinarySupportsSocialLoginSync()).toBe(false); // false until known
    expect(await caps.iosBinarySupportsSocialLogin()).toBe(expected);
    expect(caps.iosBinarySupportsSocialLoginSync()).toBe(expected);
  });
});

describe('Google and Apple offered per platform', () => {
  it.each([
    ['web', '4', true, false],
    ['android', '40', true, false],
    ['ios', '3', false, false],
    ['ios', '4', true, true],
  ] as const)('%s build %s: Google %s, Apple %s', async (platform, build, google, apple) => {
    env.platform = platform;
    env.build = build;
    const m = await load();
    await m.caps.iosBinarySupportsSocialLogin();
    expect(m.google.isIOSApp()).toBe(platform === 'ios');
    expect(m.google.googleSignInAvailable()).toBe(google);
    expect(m.apple.appleSignInAvailable()).toBe(apple);
  });

  it('iPhone without an iOS client id built in: Apple yes, Google no', async () => {
    vi.stubEnv('VITE_GOOGLE_IOS_CLIENT_ID', '');
    env.platform = 'ios';
    const m = await load();
    await m.caps.iosBinarySupportsSocialLogin();
    expect(m.google.googleSignInAvailable()).toBe(false);
    expect(m.apple.appleSignInAvailable()).toBe(true);
  });

  it('build 3: tapping cannot reach the native plugin', async () => {
    env.platform = 'ios';
    env.build = '3';
    const m = await load();
    await m.caps.iosBinarySupportsSocialLogin();
    await expect(m.google.nativeGoogleCredential()).rejects.toThrow(/not available/);
    await expect(m.apple.appleCredential()).rejects.toThrow(/not available/);
  });
});

describe('apple helpers', () => {
  it('sha256Hex matches the server hash (hex of SHA-256)', async () => {
    const { apple } = await load();
    expect(await apple.sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('Apple always gets a nonce: SHA-256 (hex) of the raw one the API receives', async () => {
    env.platform = 'ios';
    const { caps, apple } = await load();
    await caps.iosBinarySupportsSocialLogin();
    social.login.mockClear();
    const cred = await apple.appleCredential();
    expect(cred.identityToken).toBe('apple.id.token');
    expect(cred.nonce).toMatch(/^[0-9a-f]{64}$/);
    const sent = social.login.mock.calls[0]![0].options;
    expect(sent.nonce).toBe(await apple.sha256Hex(cred.nonce));
    expect(sent.nonce).not.toBe(cred.nonce);
  });
  it('no crypto.subtle: the Apple sheet is not opened (no nonce-less token)', async () => {
    env.platform = 'ios';
    const { caps, apple } = await load();
    await caps.iosBinarySupportsSocialLogin();
    social.login.mockClear();
    const subtle = Object.getOwnPropertyDescriptor(globalThis.crypto, 'subtle');
    Object.defineProperty(globalThis.crypto, 'subtle', { value: undefined, configurable: true });
    try {
      await expect(apple.appleCredential()).rejects.toThrow(/not available/);
    } finally {
      if (subtle) Object.defineProperty(globalThis.crypto, 'subtle', subtle);
      else delete (globalThis.crypto as { subtle?: unknown }).subtle;
    }
    expect(social.login).not.toHaveBeenCalled();
  });
  it('a closed sheet is not an error', async () => {
    const { apple } = await load();
    expect(apple.isCancelError({ code: 'USER_CANCELLED', message: 'The operation couldn’t be completed.' })).toBe(true);
    expect(apple.isCancelError(new Error('The user canceled the sign-in flow.'))).toBe(true);
    expect(apple.isCancelError(new Error('Network down'))).toBe(false);
  });
});
