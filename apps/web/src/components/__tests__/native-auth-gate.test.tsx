import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@lexdraft/types';
import { mountLive, wait } from '@/hooks/__tests__/headless-react';

// /auth in the apps (App.tsx). AuthView finishes a sign-in in mutate()
// callbacks (link the Apple ID / Google account tried first, then
// navigate with replace), so the route must not unmount it the moment the
// session appears: TanStack Query skips callbacks of unmounted observers.
// Mounted without act() so React orders the re-render against the promise
// callbacks exactly as in the app.
const env = vi.hoisted(() => ({ native: true }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, getPlatform: () => (env.native ? 'ios' : 'web'), isNativePlatform: () => env.native } };
});

const USER = { id: 'u1', name: 'ABC', email: 'abc@example.com' } as unknown as User;
const seen = { completed: false, dashboard: 0, signInScreen: 0 };

/** Stands in for AuthView: signs in like useSignIn and finishes in mutate()'s onSuccess. */
async function signInScreen() {
  const { useAuthStore } = await import('@/store/auth');
  return function SignInScreen() {
    const navigate = useNavigate();
    const signIn = useMutation({
      mutationFn: async () => ({ user: USER, token: 't' }),
      onSuccess: (r) => useAuthStore.getState().setSession(r.user, r.token),
    });
    useEffect(() => {
      seen.signInScreen += 1;
      signIn.mutate(undefined, {
        onSuccess: () => { seen.completed = true; navigate('/app/dashboard', { replace: true }); },
      });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
  };
}

function Dashboard() {
  useEffect(() => { seen.dashboard += 1; }, []);
  return null;
}

async function mountAuth() {
  const { NativeAuthGate } = await import('../NativeAuthGate');
  const SignInScreen = await signInScreen();
  const qc = new QueryClient();
  return mountLive(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/auth']}>
        <Routes>
          <Route path="/auth/*" element={<NativeAuthGate><SignInScreen /></NativeAuthGate>} />
          <Route path="/app/dashboard" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(async () => {
  env.native = true;
  Object.assign(seen, { completed: false, dashboard: 0, signInScreen: 0 });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined); // zustand persist: no localStorage in Node
  const { useAuthStore } = await import('@/store/auth');
  useAuthStore.getState().clear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe('/auth in the apps', () => {
  it('a sign-in on this screen runs its completion (link, then go on)', async () => {
    const m = await mountAuth();
    await wait(100);
    expect(seen.completed).toBe(true);
    expect(seen.dashboard).toBe(1);
    m.unmount();
  });

  it('already signed in when it opens (Back to sign-in): straight to the dashboard', async () => {
    const { useAuthStore } = await import('@/store/auth');
    useAuthStore.getState().setSession(USER, 't');
    const m = await mountAuth();
    await wait(100);
    expect(seen.signInScreen).toBe(0);
    expect(seen.dashboard).toBe(1);
    m.unmount();
  });

  it('website: the sign-in screen stays', async () => {
    env.native = false;
    const { useAuthStore } = await import('@/store/auth');
    useAuthStore.getState().setSession(USER, 't');
    const m = await mountAuth();
    await wait(100);
    expect(seen.signInScreen).toBe(1);
    m.unmount();
  });
});
