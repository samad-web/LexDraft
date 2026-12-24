// "Book a guided demo" on /signup?intent=demo opens this booking page in a
// new tab. The visitor picks the slot there and the booking service emails
// the confirmation; DifAi only keeps the lead (demo_requests).
export const DEMO_CALENDAR_URL = 'https://calendar.app.google/Gb17wpbizdyMUT6ZA';

/** Opens the booking page in a new tab. Call it inside the click handler so
 *  the browser doesn't block it. Returns false when the browser blocked it.
 *  (Passing 'noopener' to window.open makes it return null even when the tab
 *  opened, so the opener link is cut by hand instead.) */
export function openDemoCalendar(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window.open(DEMO_CALENDAR_URL, '_blank');
  if (!win) return false;
  try { win.opener = null; } catch { /* cross-origin already */ }
  return true;
}
