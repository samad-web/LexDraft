/**
 * Co-counsel guest mode (owner 2026-12-30). Someone who joined DifAi through
 * a co-counsel handover link, and has no plan of their own, can open only the
 * matters shared with them: the list and each matter. Nothing else in the app
 * opens for them; any other address brings them back to the list.
 *
 * Applies only to accounts that have not finished onboarding (no plan). An
 * advocate with their own plan who accepts a handover keeps their full app.
 */

/** Where a guest lands: the list of matters shared with them. */
export const GUEST_HOME = '/app/co-counsel';

/** The only pages a guest can open. */
export function isGuestPath(pathname: string): boolean {
  return /^\/app\/co-counsel(?:\/[^/]+)?\/?$/.test(pathname);
}

export type NotOnboardedRoute = { kind: 'guest' } | { kind: 'redirect'; to: string };

/**
 * Where an account without a plan goes (App.tsx, after the /onboarding route).
 * - Back from payment (?checkout=...): the onboarding screen that confirms it.
 * - A guest page: shown in the guest shell.
 * - Anything else: a guest (one or more shared matters) goes to the list;
 *   anyone else picks a plan, as before.
 */
export function notOnboardedRoute(pathname: string, search: string, hasSharedMatters: boolean | null): NotOnboardedRoute {
  if (/[?&]checkout=/.test(search)) return { kind: 'redirect', to: `/onboarding${search}` };
  if (isGuestPath(pathname)) return { kind: 'guest' };
  // null = the list could not be loaded (no signal, server error). The list
  // page shows that and reloads by itself; the plan page would strand a guest.
  if (hasSharedMatters !== false) return { kind: 'redirect', to: GUEST_HOME };
  return { kind: 'redirect', to: `/onboarding${search}` };
}
