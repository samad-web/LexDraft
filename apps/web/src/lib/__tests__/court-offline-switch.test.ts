// court-offline (owner 2026-12-29): no signal → Court Mode by itself; a
// sign-in that ran out keeps the advocate in DifAi instead of signing out.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import type { User } from '@lexdraft/types';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { apiClient } from '../api';
import { useAuthStore } from '../../store/auth';
import { gateFor, noteTyping, pageName, shouldSwitch } from '../../components/OfflineGate';
import { signInAgainText } from '../../components/SignInAgainBanner';

const user = { id: 'u1', email: 'a@example.com', name: 'A' } as unknown as User;

function answer401(code: string | null = 'session_expired') {
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    const response = { data: code ? { error: 'x', code } : { error: 'Invalid code' }, status: 401, statusText: 'Unauthorized', headers: {}, config };
    throw new AxiosError('401', 'ERR_BAD_REQUEST', config, null, response as never);
  };
}

describe('court-offline: which page opens', () => {
  it('a sign-in that ran out: home becomes Court Mode, server pages ask to sign in again', () => {
    expect(gateFor('/app/dashboard', false, true)).toBe('court');
    expect(gateFor('/app/cases/1', false, true)).toBe('sign-in-again');
    expect(gateFor('/app/court/1', false, true)).toBe('show');
    expect(gateFor('/app/calculators', false, true)).toBe('show');
    expect(gateFor('/app/cases/1', true, true)).toBe('needs-internet'); // offline says why first
    expect(gateFor('/app/cases/1', false, false)).toBe('show');
  });

  it('moves to Court Mode by itself only from server pages nobody typed on', () => {
    noteTyping(null);
    expect(shouldSwitch('/app/dashboard')).toBe(true);
    expect(shouldSwitch('/app/cases/1')).toBe(true);
    expect(shouldSwitch('/app/court')).toBe(false);
    expect(shouldSwitch('/app/limitation')).toBe(false);
    expect(shouldSwitch('/auth')).toBe(false);
    noteTyping('/app/draft');
    expect(shouldSwitch('/app/draft')).toBe(false); // typed text stays
    expect(shouldSwitch('/app/cases')).toBe(true);
    noteTyping(null);
  });

  it('names the page to go back to', () => {
    expect(pageName('/app/dashboard')).toBe('Home');
    expect(pageName('/app/draft?case=1')).toBe('Drafting');
    expect(pageName('/app/xyz')).toBe('the last page');
  });

  it('the bar says what still works and what waits', () => {
    expect(signInAgainText(false, 0)).toBe('Your sign-in ran out. Court Mode and saved cases still work.');
    expect(signInAgainText(true, 2)).toContain('2 changes will send after you sign in.');
    expect(signInAgainText(true, 2)).toContain('when you have internet');
  });
});

describe('court-offline: a 401 does not sign the advocate out', () => {
  beforeEach(() => { useAuthStore.getState().clear(); useAuthStore.getState().setSession(user, 'tok-1'); });

  it('sign-in ran out: stays signed in, asked to sign in again', async () => {
    answer401();
    await apiClient.get('/api/cases').catch(() => undefined);
    const s = useAuthStore.getState();
    expect(s.user?.id).toBe('u1');
    expect(s.token).toBe('tok-1');
    expect(s.signInAgain).toBe(true);
  });

  it('signing in again clears it', async () => {
    answer401();
    await apiClient.get('/api/cases').catch(() => undefined);
    useAuthStore.getState().setSession(user, 'tok-2');
    expect(useAuthStore.getState().signInAgain).toBe(false);
  });

  it('a late answer to a call made with an older token changes nothing', async () => {
    apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      useAuthStore.getState().renewToken('tok-new'); // renewed while the call was out
      const response = { data: { error: 'Invalid or expired token', code: 'session_expired' }, status: 401, statusText: 'Unauthorized', headers: {}, config };
      throw new AxiosError('401', 'ERR_BAD_REQUEST', config, null, response as never);
    };
    await apiClient.get('/api/cases').catch(() => undefined);
    expect(useAuthStore.getState().signInAgain).toBe(false);
  });

  it('an account the firm turned off is still signed out at once', async () => {
    answer401('account_inactive');
    vi.stubGlobal('window', { location: { pathname: '/auth', assign: () => undefined } });
    await apiClient.get('/api/cases').catch(() => undefined);
    vi.unstubAllGlobals();
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('a 401 that is not about the session (wrong MFA code, share password) changes nothing', async () => {
    answer401(null);
    await apiClient.post('/api/me/mfa/verify', {}).catch(() => undefined);
    expect(useAuthStore.getState()).toMatchObject({ signInAgain: false, token: 'tok-1' });
  });

  it('superadmin console: a sign-in that ran out signs in afresh (no bar there)', async () => {
    useAuthStore.getState().setSession({ ...user, isSuperadmin: true } as User, 'tok-1');
    answer401();
    await apiClient.get('/api/admin/firms').catch(() => undefined);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('a late "account turned off" for an older session does not wipe a new sign-in', async () => {
    apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      useAuthStore.getState().setSession(user, 'tok-new');
      const response = { data: { error: 'off', code: 'account_inactive' }, status: 401, statusText: 'Unauthorized', headers: {}, config };
      throw new AxiosError('401', 'ERR_BAD_REQUEST', config, null, response as never);
    };
    await apiClient.get('/api/cases').catch(() => undefined);
    expect(useAuthStore.getState().token).toBe('tok-new');
  });

  it('signing out clears the flag', () => {
    useAuthStore.getState().markSignInAgain();
    useAuthStore.getState().clear();
    expect(useAuthStore.getState().signInAgain).toBe(false);
    useAuthStore.getState().markSignInAgain(); // nobody signed in: nothing to mark
    expect(useAuthStore.getState().signInAgain).toBe(false);
  });
});

describe('court-offline: work in progress is never switched away from', () => {
  it('a page he chose to go back to is not switched away from again for 5 minutes', async () => {
    const { holdPage, HOLD_MS } = await import('../../components/OfflineGate');
    noteTyping(null);
    const t = Date.now();
    holdPage('/app/cases', t);
    expect(shouldSwitch('/app/cases', t + 1000)).toBe(false);
    expect(shouldSwitch('/app/cases?q=1', t + 1000)).toBe(false);
    expect(shouldSwitch('/app/cases', t + HOLD_MS + 1)).toBe(true);
  });
});

describe('court-offline: saved cases after a sign-in ran out', () => {
  it('stay readable for 7 days, then only unsent work is kept', async () => {
    const { staleSignIn, SIGN_IN_AGAIN_KEEP_MS } = await import('../court/store');
    const t = Date.now();
    expect(staleSignIn({ signInAgain: true, signInAgainAt: t - 1000 }, t)).toBe(false);
    expect(staleSignIn({ signInAgain: true, signInAgainAt: t - SIGN_IN_AGAIN_KEEP_MS - 1 }, t)).toBe(true);
    expect(staleSignIn({ signInAgain: false, signInAgainAt: t - SIGN_IN_AGAIN_KEEP_MS - 1 }, t)).toBe(false);
  });
});
