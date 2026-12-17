import { Capacitor } from '@capacitor/core';

/** The live site. The Android app runs from https://localhost (its own files), so
 *  it talks to the API here and gives people links here (court-mode-app-install). */
export const LIVE_ORIGIN = 'https://difai.in';

/** Base URL for API calls: VITE_API_URL if set at build, the live site in the app,
 *  otherwise the page's own origin (the website and the dev proxy). */
export function apiBase(): string {
  return import.meta.env.VITE_API_URL || (Capacitor.isNativePlatform() ? LIVE_ORIGIN : '');
}

/** Origin for links meant for other people (invites, share links). */
export function publicOrigin(): string {
  return Capacitor.isNativePlatform() ? LIVE_ORIGIN : window.location.origin;
}
