import type { NavGroup } from './nav-config';

/** Already a tab in the iPhone tab bar, or shown elsewhere on the More page. */
const NOT_IN_MORE = new Set(['dashboard', 'hearings', 'draft', 'cases', 'settings', 'billing']);

/**
 * The More page's sections: the sidebar groups minus what the tab bar already
 * has, Settings (its own row at the end) and Plan & Billing (plans are bought
 * on difai.in, never in the app: features/play-sign-in-only.md). Land Records
 * follows the sidebar: hidden when switched off, "Soon" when not yet on.
 */
export function moreGroups(groups: NavGroup[], landStatus?: string): NavGroup[] {
  return groups
    .map((g) => ({
      ...g,
      items: g.items
        .filter((i) => !NOT_IN_MORE.has(i.id))
        .filter((i) => !(i.id === 'land-records' && landStatus === 'disabled'))
        .map((i) => (i.id === 'land-records' && landStatus === 'coming_soon' ? { ...i, badge: 'SOON' } : i)),
    }))
    .filter((g) => g.items.length > 0);
}
