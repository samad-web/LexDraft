import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { backLabel, backPlan, parentTitle } from '../ios-nav';
import { isLegalPath, legalBackTarget } from '../LegalBackBar';

// iPhone check 2026-12-30 (5 screenshot reviews): every case tab added a Back
// step ("‹ ABC v. XYZ" on ABC v. XYZ), More pages showed whatever came before
// ("‹ Land Records" on Leads), Sanhita was titled "Legal Research", and the
// signed-out legal pages had no way back.
const read = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');

describe('tab strips replace the history entry', () => {
  it('useUrlTab (case tabs, Settings, Insights, Calculators, Research, Manage) replaces', () => {
    expect(read('hooks/useUrlTab.ts')).toMatch(/return p;\s*\n\s*\}, \{ replace: true \}\);/);
  });
  it('section tabs (Hearings, Legal Research | Sanhita, Documents, ...) replace', () => {
    expect(read('components/shell/SectionTabs.tsx')).toMatch(/onChange=\{\(to\) => navigate\(to, \{ replace: true \}\)\}/);
  });
});

describe('backPlan', () => {
  it('a More page opened from More pops back to More', () => {
    expect(backPlan('/app/leads', { path: '/app/more', title: 'More' }, true)).toEqual({ label: 'More', pop: true, to: '/app/more' });
  });
  it('a More page opened from Home pops back to Home', () => {
    expect(backPlan('/app/limitation', { path: '/app/dashboard', title: 'Home' }, true)).toMatchObject({ label: 'Home', pop: true });
  });
  it('a More page reached from an unrelated page goes to More instead', () => {
    expect(backPlan('/app/leads', { path: '/app/land-records', title: 'Land Records' }, true)).toEqual({ label: 'More', pop: false, to: '/app/more' });
    expect(backPlan('/app/settings', { path: '/app/billing', title: 'Plan & Billing' }, true)).toEqual({ label: 'More', pop: false, to: '/app/more' });
    expect(backPlan('/app/clients', { path: '/app/cases/1', title: 'ABC v. XYZ' }, true)).toMatchObject({ label: 'More', pop: false });
  });
  it('drill-downs keep the previous screen', () => {
    expect(backPlan('/app/clients/9', { path: '/app/cases/1', title: 'ABC v. XYZ' }, true)).toEqual({ label: 'ABC v. XYZ', pop: true, to: '/app/clients' });
    expect(backPlan('/app/cases/1', { path: '/app/cases', title: 'Cases' }, true)).toMatchObject({ label: 'Cases', pop: true });
  });
  it('a section page opened from one of its own sub-pages pops', () => {
    expect(backPlan('/app/clients', { path: '/app/clients/9', title: 'ABC' }, true)).toMatchObject({ label: 'ABC', pop: true });
  });
  it('no history: the parent, named', () => {
    expect(backPlan('/app/cases/1', undefined, false)).toEqual({ label: 'Cases', pop: false, to: '/app/cases' });
    expect(backPlan('/app/settings', undefined, false)).toEqual({ label: 'More', pop: false, to: '/app/more' });
  });
  it('the same page underneath (a stale entry) goes to the parent', () => {
    expect(backPlan('/app/cases/1', { path: '/app/cases/1?tab=hearings', title: 'ABC v. XYZ' }, true)).toMatchObject({ pop: false, to: '/app/cases' });
  });
  it('labels fit the smallest iPhone: longer titles read "Back"', () => {
    expect(backLabel('Legal Research')).toBe('Back');
    expect(backLabel('Title Reports')).toBe('Back');
    expect(backLabel('ABC v. XYZ')).toBe('ABC v. XYZ');
    expect(parentTitle('/app/dashboard')).toBe('Home');
    expect(parentTitle('/app/more')).toBe('More');
  });
  it('the nav bar uses the plan and names a grouped page by its own tab', () => {
    const bar = read('components/shell/IosNavBar.tsx');
    expect(bar).toMatch(/backPlan\(path, idx > 0 \? screenAt\(idx - 1\) : undefined, idx > 0\)/);
    expect(bar).toMatch(/if \(plan\.pop && historyIdx\(\) > 0\) navigate\(-1\);\s*\n\s*else navigate\(plan\.to, \{ replace: true \}\);/);
    expect(bar).toMatch(/compactTitle\(path, meta\.tab \?\? meta\.title, large\.text\)/);
    expect(read('components/shell/page-meta.ts')).toMatch(/located\.item\.tabs\?\.find\(\(t\) => pathMatches\(location\.pathname, t\.to\)\)\?\.label/);
  });
});

describe('legal pages in the iPhone app', () => {
  it('Back: previous screen, else the app or sign-in', () => {
    expect(legalBackTarget(true, false)).toBe(-1);
    expect(legalBackTarget(false, true)).toBe('/app/more');
    expect(legalBackTarget(false, false)).toBe('/auth');
  });
  it('only the legal pages get it', () => {
    expect(isLegalPath('/privacy')).toBe(true);
    expect(isLegalPath('/terms/')).toBe(true);
    expect(isLegalPath('/delete-account')).toBe(true);
    expect(isLegalPath('/auth')).toBe(false);
    expect(isLegalPath('/')).toBe(false);
  });
  it('the bar shows only in the iPhone app and sits under the clock; the legal text file is untouched', () => {
    expect(read('App.tsx')).toMatch(/\{ios && isLegalPath\(location\.pathname\) && <LegalBackBar \/>\}/);
    expect(read('views/LegalView.tsx')).not.toMatch(/LegalBackBar/);
    const css = read('styles/ios-app.css');
    expect(css).toMatch(/html\.ios-app \.legal-ios-bar \{[^}]*position: sticky;[^}]*height: calc\(44px \+ var\(--safe-top\)\);[^}]*padding: var\(--safe-top\) 8px 0;/);
    expect(css).toMatch(/html\.ios-app \.legal-ios-bar ~ \.legal-page \{ padding-top: 0; \}/);
  });
});
