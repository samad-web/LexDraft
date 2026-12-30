import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUEST_HOME, isGuestPath, notOnboardedRoute } from '../guest-mode';

describe('co-counsel guest mode (lib/guest-mode.ts, owner 2026-12-30)', () => {
  it('a guest can open only the shared-matters list and each shared matter', () => {
    expect(isGuestPath('/app/co-counsel')).toBe(true);
    expect(isGuestPath('/app/co-counsel/')).toBe(true);
    expect(isGuestPath('/app/co-counsel/c1')).toBe(true);
    for (const p of ['/app/dashboard', '/app/cases', '/app/cases/c1', '/app/notes', '/app/draft', '/app/court', '/app/settings', '/app/co-counsel/c1/edit', '/app/co-counselx', '/co-counsel/c1']) {
      expect(isGuestPath(p), p).toBe(false);
    }
  });

  it('every other page brings a guest back to the list', () => {
    for (const p of ['/app/dashboard', '/app/cases', '/app/notes', '/app/draft', '/app/court', '/app/settings', '/app/clients', '/app/limitation']) {
      expect(notOnboardedRoute(p, '', true), p).toEqual({ kind: 'redirect', to: GUEST_HOME });
    }
  });

  it('shared pages open in the guest shell (one case or several)', () => {
    expect(notOnboardedRoute('/app/co-counsel', '', true)).toEqual({ kind: 'guest' });
    expect(notOnboardedRoute('/app/co-counsel/c2', '', true)).toEqual({ kind: 'guest' });
  });

  it('back from payment still reaches the onboarding screen', () => {
    expect(notOnboardedRoute('/app/dashboard', '?checkout=paid', true)).toEqual({ kind: 'redirect', to: '/onboarding?checkout=paid' });
    expect(notOnboardedRoute('/app/co-counsel', '?checkout=done', true)).toEqual({ kind: 'redirect', to: '/onboarding?checkout=done' });
  });

  it('an account with no shared matters picks a plan, as before', () => {
    expect(notOnboardedRoute('/app/dashboard', '', false)).toEqual({ kind: 'redirect', to: '/onboarding' });
    expect(notOnboardedRoute('/app/cases', '?x=1', false)).toEqual({ kind: 'redirect', to: '/onboarding?x=1' });
  });

  it('if the list cannot load (no signal, server error), a guest waits on the list page, not the plan page', () => {
    expect(notOnboardedRoute('/app/dashboard', '', null)).toEqual({ kind: 'redirect', to: GUEST_HOME });
    expect(notOnboardedRoute('/app/dashboard', '?checkout=paid', null)).toEqual({ kind: 'redirect', to: '/onboarding?checkout=paid' });
  });

  it('the phone apps send a guest on /onboarding to their shared matters (no dead end)', () => {
    const app = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');
    expect(app).toContain("if (Capacitor.isNativePlatform() && (sharedMatters.data?.length ?? 0) > 0) return <Navigate to={GUEST_HOME} replace />;");
  });
});
