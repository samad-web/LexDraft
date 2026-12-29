import type { NavGroup } from './nav-config';

/** Already a tab in the iPhone tab bar, or shown elsewhere on the More page. */
const NOT_IN_MORE = new Set(['dashboard', 'hearings', 'draft', 'cases', 'settings', 'billing']);

/**
 * The More page's sections: the sidebar groups minus what the tab bar already
 * has, Settings (its own row at the end) and Plan & Billing (plans are bought
 * on difai.in, never in the app: features/play-sign-in-only.md). Land Records
 * shows only once it is on for the firm: the iPhone app never lists a
 * "coming soon" feature (App Store 2.1, unfinished features), unlike the
 * website's sidebar. The same goes for the parked features an account with
 * the server's comingSoon flag sees as SOON (eFiling, Clause Bank, ...).
 */
export function moreGroups(groups: NavGroup[], landStatus?: string): NavGroup[] {
  return groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((i) => !NOT_IN_MORE.has(i.id))
        .filter((i) => !(i.id === 'land-records' && landStatus !== 'available'))
        .filter((i) => i.badge !== 'SOON'),
    }))
    .filter((g) => g.items.length > 0);
}
