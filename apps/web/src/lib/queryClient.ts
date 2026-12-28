import { QueryClient, focusManager } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      // phase1: coming back to the tab or the app reloads what is on screen
      // (only queries older than staleTime), so a teammate's change or an
      // eCourts sync shows without a manual reload.
      refetchOnWindowFocus: true,
      retry: 1,
    },
    mutations: {
      retry: 0,
      // court-mode-connectivity: a write tried offline fails at once and the
      // offline popup explains, instead of silently waiting and running later.
      networkMode: 'always',
    },
  },
});

// The phone app: treat "back in the app" as focus too (Android does not
// always fire visibilitychange when an app returns from the background).
if (Capacitor.isNativePlatform()) {
  void import('@capacitor/app').then(({ App }) =>
    App.addListener('appStateChange', ({ isActive }) => focusManager.setFocused(isActive)),
  ).catch(() => undefined);
}
