import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// build-docs/features/cocounsel-guest-scope.md AC4, AC5 (web).
const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('co-counsel guest scope (web)', () => {
  it('AC4: a guest without a plan opens only the shared matters (list + each matter), in the guest shell, before the onboarding redirect', () => {
    const app = src('App.tsx');
    const gate = app.indexOf('if (onboarding) {');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(app.indexOf("if (location.pathname.startsWith('/onboarding'))"));
    const block = app.slice(gate, app.indexOf("if (location.pathname === '/finish-profile')"));
    expect(block).toContain('notOnboardedRoute(location.pathname, location.search,');
    expect(block).toContain('<GuestShell>');
    expect(block.match(/<Route /g)?.length).toBe(2);
    expect(block).toContain('<Route path="/app/co-counsel" element={<GuestCasesListView />} />');
    expect(block).toContain('<Route path="/app/co-counsel/:caseId" element={<GuestCaseDetailView />} />');
    // Nothing else of the app is mounted for a guest.
    expect(block).not.toMatch(/Sidebar|Topbar|MobileNav|CmdK|OfflineGate/);
    expect(src('components/co-counsel/GuestShell.tsx')).toContain("navigate('/onboarding')");
  });

  it('AC5: the plan page lists the matters shared with them', () => {
    const onb = src('views/OnboardingView.tsx');
    expect(onb).toContain('useGuestCases()');
    expect(onb).toContain('to={`/app/co-counsel/${c.caseId}`}');
    expect(onb).toContain('<SharedWithYou />');
  });
});
