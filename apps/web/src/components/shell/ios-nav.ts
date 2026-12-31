// iPhone app navigation rules (pure, tested in __tests__/ios-nav.test.ts).
import { create } from 'zustand';
import { ROUTE_TITLES, pathMatches } from './nav-config';

/** Tab bar entries in the iPhone app; `roots` are the pages that count as the tab itself. */
export const IOS_TABS = [
  { id: 'dashboard', roots: ['/app/dashboard', '/app'] },
  { id: 'hearings', roots: ['/app/causelist', '/app/calendar', '/app/diary'] },
  { id: 'draft', roots: ['/app/draft'] },
  { id: 'cases', roots: ['/app/cases'] },
  { id: 'more', roots: ['/app/more'] },
] as const;

export type IosTabId = (typeof IOS_TABS)[number]['id'];

const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path);

/** A tab's own page: no back button there, as in any iPhone app. */
export function isTabRoot(path: string): boolean {
  const p = clean(path);
  return IOS_TABS.some((t) => (t.roots as readonly string[]).includes(p));
}

/** The tab that lights up for a page: its own tab, else More (where every other page lives). */
export function tabForPath(path: string): IosTabId {
  const p = clean(path);
  for (const t of IOS_TABS) {
    if (t.id === 'more') continue;
    if ((t.roots as readonly string[]).some((r) => r !== '/app' && pathMatches(p, r)) || (t.id === 'dashboard' && p === '/app')) return t.id;
  }
  return 'more';
}

/** iOS shows the previous screen's title next to the chevron, or "Back" when that would not fit
 *  (12 characters fit beside the title on the smallest iPhone without being cut to "Legal Resear…"). */
export function backLabel(previousTitle: string | undefined, max = 12): string {
  const t = previousTitle?.trim();
  return t && t.length <= max ? t : 'Back';
}

/** Where back goes when there is no history to pop (a deep link, a cold start). */
export function parentPath(path: string): string {
  const parts = clean(path).split('/').filter(Boolean);
  return parts.length > 2 ? `/${parts.slice(0, -1).join('/')}` : tabForPath(path) === 'more' ? '/app/more' : '/app/dashboard';
}

/** What the parent screen is called: the tab's name for a tab, else its page title. */
export function parentTitle(parent: string): string | undefined {
  const p = clean(parent);
  if (p === '/app/dashboard' || p === '/app') return 'Home';
  return ROUTE_TITLES[p.split('/')[2] ?? '']?.title;
}

export interface BackPlan { label: string; pop: boolean; to: string }

/**
 * The back button (iPhone check 2026-12-30: "‹ Land Records" on Leads,
 * "‹ Plan & Billing" on Settings). iOS rule: the label names the screen Back
 * returns to. Drill-downs (a case, a client: deeper than /app/<page>) pop to
 * whatever came before. A section page (/app/<page>) pops only when it was
 * opened from a tab's own page, from its parent, or from one of its own
 * sub-pages; reached any other way (search, a link on an unrelated page) Back
 * goes to its parent instead (More for pages listed there) and says so.
 * No history (a deep link, a cold start) also goes to the parent.
 */
export function backPlan(path: string, prev: { path?: string; title?: string } | undefined, hasHistory: boolean): BackPlan {
  const p = clean(path);
  const parent = parentPath(p);
  const toParent: BackPlan = { label: backLabel(parentTitle(parent)), pop: false, to: parent };
  if (!hasHistory || !prev?.path) return toParent;
  const before = clean(prev.path.split(/[?#]/)[0] ?? prev.path);
  if (before === p) return toParent;
  const pops: BackPlan = { label: backLabel(prev.title), pop: true, to: parent };
  if (p.split('/').filter(Boolean).length > 2) return pops;
  const related = isTabRoot(before) || before === parent || before.startsWith(`${p}/`);
  return related ? pops : toParent;
}

/**
 * Large-title behaviour: the small centred title shows once the page's own big
 * title has scrolled up under the bar. 'none' = the page has no big title, so
 * the small one always shows.
 */
export function largeTitleState(titleBottom: number | null, barBottom: number, loading = false): 'none' | 'visible' | 'scrolled' {
  // While the page's code is still downloading, act as if its large title is
  // there, so the small title doesn't flash in and out on every navigation.
  if (titleBottom === null) return loading ? 'visible' : 'none';
  return titleBottom > barBottom + 2 ? 'visible' : 'scrolled';
}

/** The page's large title: [data-large-title] if the page marks one, else its first h1. */
export function findLargeTitle(root: ParentNode | null): HTMLElement | null {
  if (!root) return null;
  return root.querySelector<HTMLElement>('[data-large-title]') ?? root.querySelector<HTMLElement>('h1');
}

/** Title for the compact bar: tab roots and sidebar pages keep their nav name;
 *  deeper pages (a case, a client) use what their big title says. */
export function compactTitle(path: string, navTitle: string, largeTitleText: string | null | undefined): string {
  const p = clean(path);
  if (p === '/app/dashboard' || p === '/app') return 'Home';
  const deep = p.split('/').filter(Boolean).length > 2;
  const text = largeTitleText?.replace(/\s+/g, ' ').trim();
  return deep && text ? text : navTitle;
}

/** Titles (and paths) of the screens in this session's history, by react-router's history index. */
const titles = new Map<number, { title: string; path?: string }>();
export function rememberTitle(idx: number, title: string, path?: string): void {
  titles.set(idx, { title, ...(path ? { path } : {}) });
}
export function titleAt(idx: number): string | undefined {
  return titles.get(idx)?.title;
}
export function screenAt(idx: number): { title: string; path?: string } | undefined {
  return titles.get(idx);
}

/**
 * The page's main "add" action (the phone FAB on the website / Android). In the
 * iPhone app <FAB> hands it here and the nav bar shows it as a "+" button.
 */
export interface NavAction { id: number; ariaLabel: string; run: () => void }
interface NavActionState {
  action: NavAction | null;
  set: (a: NavAction) => void;
  clear: (id: number) => void;
}
export const useNavAction = create<NavActionState>((set, get) => ({
  action: null,
  set: (action) => set({ action }),
  clear: (id) => { if (get().action?.id === id) set({ action: null }); },
}));
