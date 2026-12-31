import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// iPhone sign-in screen (owner 2026-12-29): native layout (styles/ios-auth.css),
// Sign in with Apple + Google on build 4+, nothing that sells or signs up.
const env = vi.hoisted(() => ({ platform: 'ios', build: '4' }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return {
    ...real,
    Capacitor: { ...real.Capacitor, getPlatform: () => env.platform, isNativePlatform: () => env.platform !== 'web' },
  };
});
vi.mock('@capacitor/app', () => ({
  App: { getInfo: vi.fn(async () => ({ name: 'DifAi', id: 'in.sirahdigital.difai', build: env.build, version: '1.0.1' })) },
}));

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const PURCHASE = /₹|\bupgrade|\bbuy\b|\bpay\b|\brenew\b|see plans|pick a plan|create (your|account)|sign up|website|difai\.in|subscribe|brief pack|New to DifAi/i;

async function renderAuth(url = '/auth') {
  vi.resetModules();
  const caps = await import('../native-caps');
  await caps.iosBinarySupportsSocialLogin();
  const { AuthView } = await import('@/views/AuthView');
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  const wrap = (el: ReactNode) => <QueryClientProvider client={qc}><MemoryRouter initialEntries={[url]}>{el}</MemoryRouter></QueryClientProvider>;
  return renderToStaticMarkup(wrap(<AuthView />));
}

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'web-client.apps.googleusercontent.com');
  vi.stubEnv('VITE_GOOGLE_IOS_CLIENT_ID', 'ios-client.apps.googleusercontent.com');
});
afterEach(() => {
  env.platform = 'ios';
  env.build = '4';
  vi.unstubAllEnvs();
});

describe('iPhone sign-in screen', () => {
  it('build 4: logo, Sign in, email + password, Apple above Google, no sign-up or prices', async () => {
    const html = await renderAuth();
    expect(html).toContain('>Sign in</h1>');
    expect(html).toContain('auth-fields');
    expect(html).toMatch(/autoComplete="username"|autocomplete="username"/i);
    expect(html).toMatch(/autocomplete="current-password"/i);
    expect(html).toMatch(/inputmode="email"/i);
    const apple = html.indexOf('Sign in with Apple');
    const google = html.indexOf('Sign in with Google');
    expect(apple).toBeGreaterThan(-1);
    expect(google).toBeGreaterThan(apple);
    expect(html).not.toMatch(PURCHASE);
    // Terms / privacy open inside the app, not as pop-ups.
    expect(html).not.toContain('target="_blank"');
  });

  it('build 3 (the binary live today): email + password only', async () => {
    env.build = '3';
    const html = await renderAuth();
    expect(html).toContain('>Sign in</h1>');
    expect(html).not.toContain('Sign in with Apple');
    expect(html).not.toContain('Sign in with Google');
    expect(html).not.toContain('auth-or');
  });

  it('build 4 without an iOS Google client id: Apple only', async () => {
    vi.stubEnv('VITE_GOOGLE_IOS_CLIENT_ID', '');
    const html = await renderAuth();
    expect(html).toContain('Sign in with Apple');
    expect(html).not.toContain('Sign in with Google');
  });

  it('?signup=1 and plan-ended banners stay neutral', async () => {
    expect(await renderAuth('/auth?signup=1')).not.toMatch(PURCHASE);
    const ended = await renderAuth('/auth?reason=plan_expired');
    expect(ended).toContain('Your plan isn’t active.');
    expect(ended).not.toMatch(PURCHASE);
  });

  it('Android keeps its Google button and no Apple', async () => {
    env.platform = 'android';
    const html = await renderAuth();
    expect(html).not.toContain('Sign in with Apple');
    expect(html).toContain('auth-google');
  });

  it('no-account notices have no link or call to action', async () => {
    const { NATIVE_COPY } = await import('../play-policy');
    for (const line of [NATIVE_COPY.noGoogleAccount, NATIVE_COPY.noAppleAccount, NATIVE_COPY.googleLinkRequired,
      NATIVE_COPY.appleLinkRequired, NATIVE_COPY.appleLinkAfterSignIn, NATIVE_COPY.googleLinkAfterSignIn]) {
      expect(line).not.toMatch(PURCHASE);
      expect(line).not.toMatch(/https?:|www\./);
    }
  });
});

describe('iPhone sign-in styles', () => {
  const css = src('styles/ios-auth.css');
  it('content starts below the status bar / Dynamic Island and above the home indicator', () => {
    expect(css).toMatch(/html\.ios-app \.auth-page \{[^}]*env\(safe-area-inset-top/);
    expect(css).toMatch(/env\(safe-area-inset-bottom/);
  });
  it('fields are 17 px (no zoom on focus); every rule is iPhone-only or a new class', () => {
    expect(css).toMatch(/font-size: 17px !important/);
    const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/^[^{}@\n][^{}]*\{/gm) ?? [];
    for (const sel of selectors) {
      for (const part of sel.replace('{', '').split(',')) {
        expect(part.trim()).toMatch(/^(html\.ios-app(\[data-theme='dark'\])? |\.auth-social)/);
      }
    }
  });
  it('AuthView loads it', () => {
    expect(src('views/AuthView.tsx')).toContain("import '@/styles/ios-auth.css';");
  });
});

describe('jwtSecondsLeft (no linking with a token about to expire)', () => {
  it('reads exp; junk is 0', async () => {
    const { jwtSecondsLeft } = await import('@/hooks/useAuth');
    const payload = btoa(JSON.stringify({ exp: 1_000_100 })).replace(/=+$/, '');
    expect(jwtSecondsLeft(`h.${payload}.s`, 1_000_000_000)).toBe(100);
    expect(jwtSecondsLeft('junk')).toBe(0);
  });
});
