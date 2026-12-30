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

// Security review 2026-12-30, low items (co-counsel-lockdown.md).
describe('co-counsel accept page and guest case page (web)', () => {
  it('the public link preview never shows the sender’s note', () => {
    const view = src('views/CoCounselAcceptView.tsx');
    expect(view).not.toMatch(/\.reason\b/);
    const hook = src('hooks/useCoCounsel.ts');
    const preview = hook.slice(hook.indexOf('export interface CoCounselInvitePreview'), hook.indexOf('const KEY ='));
    expect(preview).not.toContain('reason');
  });

  it('the note shows on the guest case page, after accepting', () => {
    expect(src('views/GuestCaseDetailView.tsx')).toContain('{summary.note}');
  });

  it('a new account ticks the Terms box, and the accept request carries it', () => {
    const view = src('views/CoCounselAcceptView.tsx');
    expect(view).toContain('<TermsAgree id="cocounsel-terms" checked={agreedTerms} onChange={setAgreedTerms} />');
    expect(view).toContain('password, acceptTerms: true }');
    expect(view).toMatch(/disabled=\{accept\.isPending[^}]*!agreedTerms\}/);
    expect(view).toContain('|| !agreedTerms) return;');
    // No silent "by accepting you agree" line in place of the box.
    expect(view).not.toContain('By accepting you agree');
  });

  it('shared matters are not fetched before the Terms are agreed (the server says 403 terms_required)', () => {
    expect(src('App.tsx')).toContain('useGuestCases(!!user?.needsOnboarding && !user.needsTermsAcceptance &&');
  });
});
