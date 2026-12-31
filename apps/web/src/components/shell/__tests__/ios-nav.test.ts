import { describe, expect, it } from 'vitest';
import {
  backLabel, compactTitle, isTabRoot, largeTitleState, parentPath, rememberTitle, tabForPath, titleAt, useNavAction,
} from '../ios-nav';
import { moreGroups } from '../more-groups';
import { visibleNavGroups } from '../nav-config';

describe('iPhone tab bar', () => {
  it.each([
    ['/app/dashboard', 'dashboard'],
    ['/app', 'dashboard'],
    ['/app/causelist', 'hearings'],
    ['/app/calendar', 'hearings'],
    ['/app/diary', 'hearings'],
    ['/app/draft', 'draft'],
    ['/app/cases', 'cases'],
    ['/app/cases/42', 'cases'],
    ['/app/more', 'more'],
    ['/app/clients', 'more'],
    ['/app/settings', 'more'],
    ['/app/cases-archive', 'more'],
  ])('%s lights up %s', (path, tab) => {
    expect(tabForPath(path)).toBe(tab);
  });
  it('no back button on a tab\'s own page, a back button below it', () => {
    for (const p of ['/app/dashboard', '/app/causelist', '/app/calendar', '/app/draft', '/app/cases', '/app/cases/', '/app/more']) expect(isTabRoot(p)).toBe(true);
    for (const p of ['/app/cases/42', '/app/clients', '/app/settings', '/app/court/7']) expect(isTabRoot(p)).toBe(false);
  });
  it('back without history goes to the parent, else the tab root', () => {
    expect(parentPath('/app/cases/42')).toBe('/app/cases');
    expect(parentPath('/app/clients')).toBe('/app/more');
    expect(parentPath('/app/clients/9')).toBe('/app/clients');
  });
});

describe('back button label', () => {
  it('the previous title when it fits, else "Back"', () => {
    expect(backLabel('Cases')).toBe('Cases');
    expect(backLabel('Ramesh Kumar v. State of Tamil Nadu')).toBe('Back');
    expect(backLabel(undefined)).toBe('Back');
    expect(backLabel('  ')).toBe('Back');
  });
  it('remembers screen titles by history index', () => {
    rememberTitle(3, 'Cases');
    expect(titleAt(3)).toBe('Cases');
    expect(titleAt(99)).toBeUndefined();
  });
});

describe('large title → compact title', () => {
  it('compact title shows once the large title is under the bar, or when the page has none', () => {
    expect(largeTitleState(null, 106)).toBe('none');
    expect(largeTitleState(160, 106)).toBe('visible');
    expect(largeTitleState(107, 106)).toBe('scrolled');
    expect(largeTitleState(40, 106)).toBe('scrolled');
    // page still loading: no flash of the small title
    expect(largeTitleState(null, 106, true)).toBe('visible');
  });
  it('tab and section pages keep their nav name; deeper pages use their big title', () => {
    expect(compactTitle('/app/dashboard', 'Dashboard', 'Good evening, Arjun')).toBe('Home');
    expect(compactTitle('/app/cases', 'Cases', 'Cases')).toBe('Cases');
    expect(compactTitle('/app/clients', 'Clients', 'Your clients')).toBe('Clients');
    expect(compactTitle('/app/cases/42', 'Cases', '  Kumar v.\n State ')).toBe('Kumar v. State');
    expect(compactTitle('/app/cases/42', 'Cases', null)).toBe('Cases');
  });
});

describe('FAB → nav bar "+"', () => {
  it('the newest page action wins and only its own unmount clears it', () => {
    const s = useNavAction.getState();
    s.set({ id: 1, ariaLabel: 'New case', run: () => {} });
    s.set({ id: 2, ariaLabel: 'New task', run: () => {} });
    s.clear(1);
    expect(useNavAction.getState().action?.ariaLabel).toBe('New task');
    s.clear(2);
    expect(useNavAction.getState().action).toBeNull();
  });
});

describe('More page sections', () => {
  const all = ['matter.view', 'client.view', 'leads.view', 'drafting.ai', 'billing.view', 'team.messaging', 'shared.documents', 'tools.calculators', 'research.basic'];
  const ids = (land?: string) => moreGroups(visibleNavGroups(all, 'Practice'), land).flatMap((g) => g.items.map((i) => i.id));
  it('leaves out what the tab bar has, Settings (own row) and Plan & Billing (bought on the web)', () => {
    const list = ids();
    for (const id of ['dashboard', 'hearings', 'draft', 'cases', 'settings', 'billing']) expect(list).not.toContain(id);
    for (const id of ['clients', 'tasks', 'documents', 'court-mode', 'invoices']) expect(list).toContain(id);
  });
  it('Land Records only once it is on (no "coming soon" feature in the iPhone app, App Store 2.1)', () => {
    expect(ids('disabled')).not.toContain('land-records');
    expect(ids('coming_soon')).not.toContain('land-records');
    expect(ids(undefined)).not.toContain('land-records');
    expect(ids('available')).toContain('land-records');
    const g = moreGroups(visibleNavGroups(all, 'Practice'), 'available').flatMap((x) => x.items).find((i) => i.id === 'land-records');
    expect(g?.badge).toBeUndefined();
  });
  it('an account that sees parked features as SOON gets none of them on the More page', () => {
    const withSoon = moreGroups(visibleNavGroups([...all, 'drafting.clauses'], 'Practice', { comingSoon: true }), 'available')
      .flatMap((g) => g.items);
    expect(withSoon.some((i) => i.badge === 'SOON')).toBe(false);
    expect(withSoon.map((i) => i.id)).not.toContain('efiling');
    expect(withSoon.map((i) => i.id)).toContain('clients');
  });
});
