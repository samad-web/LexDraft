import { useState, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuthStore } from '@/store/auth';

/**
 * /auth in the Android and iPhone apps: a user who is ALREADY signed in when
 * the sign-in screen opens (Back, the iPhone edge swipe) goes to the dashboard.
 *
 * Decided once, when /auth opens. A sign-in that completes on this screen
 * keeps AuthView mounted until its own completion has run (link the Apple ID
 * or Google account the user tried first, then go on with replace). Swapping
 * the element the moment the session appeared unmounted AuthView first, and
 * TanStack Query never calls the mutate() callbacks of an unmounted
 * component, so that completion was silently skipped.
 */
export function NativeAuthGate({ children }: { children: ReactNode }) {
  const [signedInOnOpen] = useState(() => !!useAuthStore.getState().user);
  if (Capacitor.isNativePlatform() && signedInOnOpen) return <Navigate to="/app/dashboard" replace />;
  return <>{children}</>;
}
