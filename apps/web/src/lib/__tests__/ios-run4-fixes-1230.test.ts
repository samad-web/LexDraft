import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// iPhone simulator walk 4 (2026-12-30): actions this account can't use,
// raw error text, empty cards, the wrong Act on the stamp-duty tab, the
// payments policy link in the app, and Back hidden under the keyboard.
const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('iPhone walk 4 fixes (2026-12-30)', () => {
  it('case "More actions" offers the engagement letter only with engagement.letters', () => {
    const v = read('views/CaseDetailView.tsx');
    expect(v).toMatch(/const canEngage = useCan\('engagement\.letters'\);/);
    expect(v).toMatch(/\.\.\.\(canEngage \? \[\{\s*label: generateLetter\.isPending/);
  });

  it('eFiling: no raw "no session" text, the advocate-facing message instead', () => {
    const p = read('components/efiling/PortalLoginPanel.tsx');
    expect(p).not.toMatch(/new Error\('no session'\)/);
    expect(p).toMatch(/if \(!id\) throw new Error\(PORTAL_UNREACHABLE\);/);
    expect(p).toMatch(/const PORTAL_UNREACHABLE = 'Could not reach the eFiling portal right now\. Try again in a few minutes\.';/);
  });

  it('Settings: no empty card when a row has nothing to tap (phone notifications off)', () => {
    const s = read('views/SettingsView.tsx');
    expect(s).toMatch(/children != null && children !== false && <div className=\{`fm-set-card/);
    expect(s).toMatch(/const hasAction = push\.state === 'granted' \|\| push\.state === 'prompt';/);
    expect(s).toMatch(/\{hasAction && <div className="fm-set-actions">/);
  });

  it('stamp-duty tab points at the stamp duty schedule, not the Court Fees Act', () => {
    const c = read('views/CalculatorsView.tsx');
    expect(c).toMatch(/verification=\{\{ \.\.\.data\.verification, source: `the \$\{stateName\} stamp duty schedule` \}\}/);
  });

  it('legal footer: no refunds link in the iPhone app', () => {
    expect(read('styles/ios-app.css')).toMatch(/html\.ios-app \.legal-page footer a\[href="\/refund-policy"\] \{ display: none; \}/);
    // The footer link still renders as an <a href="/refund-policy"> (react-router Link).
    expect(read('views/LegalView.tsx')).toMatch(/<Link to="\/refund-policy" style=\{linkStyle\}>Refunds and cancellation<\/Link>/);
  });

  it('reset password: a top-left "‹ Sign in" in the iPhone app', () => {
    const f = read('components/ForgotPassword.tsx');
    expect(f).toMatch(/\{isIOSUI\(\) && \(\s*<div className="auth-ios-bar">\s*<button type="button" className="auth-ios-back" onClick=\{goBack\}/);
    const css = read('styles/ios-app.css');
    // A solid strip (content scrolls under it), clear of the landscape inset, with room made in the head.
    expect(css).toMatch(/html\.ios-app \.auth-ios-bar \{[^}]*position: fixed;[^}]*top: var\(--safe-top\);[^}]*padding-left: max\(8px, env\(safe-area-inset-left, 0px\)\);[^}]*background: var\(--bg-base\);/);
    expect(css).toMatch(/html\.ios-app \.auth-signin-head:has\(> \.auth-ios-bar\) \{ padding-top: 44px; \}/);
  });
});
