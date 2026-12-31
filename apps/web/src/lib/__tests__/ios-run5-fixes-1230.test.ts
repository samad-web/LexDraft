import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NO_ACCESS_COPY, forbiddenCopy } from '../forbidden-copy';
import { citationText } from '@/views/CalculatorsView';
import { bannerText } from '@/components/OfflineBanner';
import { statusFor } from '@/views/DocumentsView';
import { formatRelativeTime } from '@/store/notifications';
import { creditAmount } from '@/lib/credit-costs';
import { compactAgo, docWhen, readableDates } from '@/lib/time-ago';
import { readdirSync, statSync } from 'node:fs';
import { avatarLetters } from '@/views/TasksView';
import { taskOverdue } from '@/components/case/CaseTabs';
import { isOnlyGap, placeholderName, safeFileName, shownName, withShownName } from '@/lib/doc-name';

// iPhone simulator walk 5 (2026-12-30): New matter under the clock, plan /
// role pages opened by link showing errors, wording that read as a status,
// the 404 title, dark-mode disabled buttons and the native gap by the keyboard.
const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('iPhone walk 5 fixes (2026-12-30)', () => {
  it('New matter (.cs-dialog) is a bottom sheet clear of the clock and follows the keyboard', () => {
    const css = read('styles/ios-app.css');
    expect(css).toMatch(/html\.ios-app \.cs-dialog-scrim \{\s*align-items: flex-end;\s*padding: calc\(var\(--safe-top\) \+ 8px\) 0 0;/);
    expect(css).toMatch(/html\.ios-app \.cs-dialog \{\s*width: 100%;\s*max-height: 100%;/);
    expect(css).toMatch(/html\.ios-app\.kb-open \.cs-dialog-foot \{ position: static; padding-bottom: 16px; \}/);
    expect(css).toMatch(/html\.ios-app\.kb-open \.cs-dialog-scrim \{\s*top: var\(--vv-top, 0px\);\s*bottom: auto;\s*height: var\(--vv-height, 100%\);/);
  });

  it('plan / role pages say "not part of your account" instead of loading into a 403', () => {
    const app = read('App.tsx');
    for (const [path, feature] of [
      ['/app/firm', 'firm.dashboard.view'],
      ['/app/coverage', 'coverage.requests'],
      ['/app/practice-analytics', 'practice.analytics'],
      ['/app/engagement', 'engagement.letters'],
    ] as const) {
      expect(app).toMatch(new RegExp(`path="${path}"\\s+element=\\{<NeedsFeature feature="${feature.replace(/\./g, '\\.')}"`));
    }
    // The analytics API checks reports.activity, not the menu's analytics.firm: no gate there.
    expect(app).toMatch(/path="\/app\/analytics"\s+element=\{<AnalyticsView \/>\}/);
    const gate = read('components/NeedsFeature.tsx');
    expect(gate).toMatch(/if \(!features \|\| features\.includes\(feature\)\) return <>\{children\}<\/>;/);
    // Only this session's server answer blocks (not the list remembered on the device).
    expect(gate).toMatch(/const features = q\.dataUpdatedAt > 0 \? q\.data\?\.features : undefined;/);
    // No purchase prompt in what it shows (App Store 3.1.1); comments stripped.
    const code = gate.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/difai\.in|upgrade|buy|subscribe/i);
  });

  it('403 wording names the plan or role, not "ask your firm admin" (the admin read it)', () => {
    expect(NO_ACCESS_COPY).toBe("This isn't included in your plan or role.");
    expect(forbiddenCopy(403, "Forbidden: missing 'practice.analytics'")).toBe(NO_ACCESS_COPY);
  });

  it('adjourn buttons are actions ("Mark adjourned"), not a status beside an upcoming hearing', () => {
    expect(read('components/case/CaseTabs.tsx')).toMatch(/Mark adjourned/);
    expect(read('components/DayHearingsModal.tsx')).toMatch(/Mark adjourned/);
  });

  it('Add hearing: the case list does not open by itself in the app', () => {
    expect(read('components/NewHearingModal.tsx')).toMatch(/autoFocus=\{!caseLabel && !isIOSUI\(\)\}/);
  });

  it('sign-out confirmation is destructive (red)', () => {
    expect(read('components/shell/MorePage.tsx')).toMatch(/confirmLabel: 'Sign out', cancelLabel: 'Cancel', danger: true/);
  });

  it('an address with no page is titled "Page not found", not its raw path', () => {
    expect(read('components/shell/page-meta.ts')).toMatch(/\{ title: 'Page not found', eyebrow: '' \}/);
    expect(read('App.tsx')).toMatch(/\{isIOSUI\(\) \? 'Go to Home' : 'Back to Dashboard'\}/);
  });

  it('sign-in disabled buttons: one visible grey fill in light and dark', () => {
    const css = read('styles/ios-auth.css');
    expect(css).toMatch(/html\.ios-app \.auth-page \.auth-submit:disabled \{\s*opacity: 1;/);
    expect(css).toMatch(/html\.ios-app\[data-theme='dark'\] \.auth-page \.auth-submit:disabled \{/);
  });

  it('eFiling captcha box is white only behind a captcha image', () => {
    expect(read('components/efiling/PortalLoginPanel.tsx')).toMatch(/background: captchaImage \? '#ffffff' : 'var\(--bg-surface\)'/);
  });

  it('native: the view behind the WebView uses the page colour (no black gap by the keyboard)', () => {
    const swift = readFileSync(resolve(__dirname, '../../..', 'ios/App/App/SceneDelegate.swift'), 'utf8');
    // The WebView IS the bridge controller's root view (Capacitor loadView), so the gap shows the window.
    expect(swift).toMatch(/window\?\.backgroundColor = \.systemGroupedBackground/);
    expect(swift).not.toMatch(/^\s*view\.backgroundColor = /m);
  });
});

describe('iPhone walk 6 fixes (2026-12-30)', () => {
  it('sheets in the app focus themselves, not their first field (no keyboard / case list on open)', () => {
    expect(read('components/Modal.tsx')).toMatch(/const first = isIOSUI\(\) \? null : root\.querySelector<HTMLElement>\(/);
  });
  it('/app/manage without admin.users: the calm page, not a silent jump to Home', () => {
    expect(read('App.tsx')).toMatch(/path="\/app\/manage"\s+element=\{<NeedsFeature feature="admin\.users" title="Roles & Access"><ManageView \/><\/NeedsFeature>\}/);
  });
  it('deletion row describes a request, not something already done', () => {
    const s = read('views/SettingsView.tsx');
    expect(s).not.toMatch(/Your data is marked for deletion and purged after the retention window\./);
    expect(s).toMatch(/Asks to delete your account: you are signed out and can’t sign in again, and after the waiting period your account and personal data are erased\./);
  });
  it('"Delete case" in More actions is red', () => {
    expect(read('components/MoreMenu.tsx')).toMatch(/className=\{`more-menu-item\$\{it\.danger \? ' is-danger' : ''\}`\}/);
    expect(read('views/CaseDetailView.tsx')).toMatch(/label: 'Delete case',\s*icon: 'trash' as const,\s*danger: true,/);
    expect(read('styles/globals.css')).toMatch(/\.more-menu-item\.is-danger \{ color: var\(--danger\); \}/);
  });
  it('/app/members without admin.users (its list API): the calm page', () => {
    expect(read('App.tsx')).toMatch(/path="\/app\/members"\s+element=\{<NeedsFeature feature="admin\.users" title="Members"><MembersView \/><\/NeedsFeature>\}/);
  });
  it('plain words in the case AI tab and a letterhead option that fits a phone', () => {
    const m = read('components/matter-intel/MatterIntelPanel.tsx');
    expect(m).not.toMatch(/Ingest at least|grounded chat|synthesised/);
    expect(read('components/letterhead/LetterheadPicker.tsx')).toMatch(/'Default \(none yet\)'/);
  });
  it('sheets keep a self-focused field focused, and no case list pops up on Add deadline / Request coverage', () => {
    const m = read('components/Modal.tsx');
    // The keep-focus check (web only since review 1230) runs before the shell focus.
    expect(m.indexOf('if (!isIOSUI() && root.contains(document.activeElement)) return;')).toBeGreaterThan(-1);
    expect(m.indexOf('if (!isIOSUI() && root.contains(document.activeElement)) return;')).toBeLessThan(m.indexOf('const first = isIOSUI() ? null'));
    expect(m).toMatch(/if \(e\.shiftKey && \(active === first \|\| active === root\)\) \{/);
    expect(read('components/NewLimitationModal.tsx')).toMatch(/autoFocus=\{!editing && !forCase && !isIOSUI\(\)\}/);
    expect(read('components/RequestCoverageModal.tsx')).toMatch(/autoFocus=\{!defaults\?\.caseLabel && !isIOSUI\(\)\}/);
  });
  it('the Members menu entry needs admin.users, like the page', () => {
    expect(read('components/shell/nav-config.ts')).toMatch(/\{ label: 'Members',\s+to: '\/app\/members', requiresFeature: 'admin\.users' \}/);
  });
  it('placeholders short enough for a 375pt phone; 404 without a raw path in the app', () => {
    const checks: Array<[string, RegExp]> = [
      ['components/DiaryAssistantBar.tsx', /placeholder="Ask or log a hearing"/],
      ['views/CourtModeView.tsx', /placeholder="Search cases, notes, documents"/],
      ['views/FormatsView.tsx', /placeholder="Search formats, e\.g\. vakalat"/],
      ['views/PhysicalDocsView.tsx', /placeholder="Search title, file no\., location"/],
      ['views/ExpensesView.tsx', /placeholder="Search description or category"/],
      ['components/shell/CmdK.tsx', /placeholder="Search matters, CNR, clients, pages"/],
      ['views/BareActsView.tsx', /placeholder="Section or words, e\.g\. 103"/],
    ];
    for (const [file, re] of checks) expect(read(file)).toMatch(re);
    expect(read('App.tsx')).toMatch(/description=\{isIOSUI\(\) \? 'This page doesn’t exist or has moved\.' :/);
  });
  it('walk 7: deletion copy, AI tab, documents header, no sticky hover on primary buttons', () => {
    const s = read('views/SettingsView.tsx');
    expect(s).not.toMatch(/retention window/);
    expect(read('components/DeletionConfirmModal.tsx')).toMatch(/You are signed out and can’t sign in again\./);
    expect(read('components/matter-intel/MatterIntelPanel.tsx')).not.toMatch(/ingested yet/);
    const css = read('styles/ios-app.css');
    expect(css).toMatch(/html\.ios-app \.cs-docs-head \.cs-count \{ margin-right: auto; \}/);
    expect(css).toMatch(/@media \(hover: none\) \{\s*html\.ios-app \.btn-primary:hover,/);
  });
  it('review 1230: iPhone sheets never open with the keyboard; deletion copy matches the API', () => {
    const modal = read('components/Modal.tsx');
    // autoFocus fields keep focus on the web only; the iPhone app focuses the sheet.
    expect(modal).toMatch(/if \(!isIOSUI\(\) && root\.contains\(document\.activeElement\)\) return;/);
    expect(modal).toMatch(/useIsoLayoutEffect\(\(\) => \{\s*if \(!open \|\| !rendered \|\| !isIOSUI\(\)\) return;/);
    expect(read('components/NewCaseModal.tsx')).toMatch(/autoFocus=\{!isIOSUI\(\)\}/);
    // A deletion request deactivates the account (dpdp.service requestDeletion), so
    // the in-app cancel can't be reached: no copy may promise it.
    const copy = ['views/SettingsView.tsx', 'components/DeletionConfirmModal.tsx'].map(read).join('\n');
    expect(copy).not.toMatch(/You can cancel (until then|from this page)|can cancel within the waiting period|until then you can cancel|RETENTION WINDOW/);
    expect(copy).toMatch(/To cancel before then, write to \$\{OPERATOR\.email\}/);
    const settings = read('views/SettingsView.tsx');
    expect(settings).toMatch(/navigate\('\/auth\?reason=account_deleted', \{ replace: true \}\)/);
    const auth = read('views/AuthView.tsx');
    expect(auth).toMatch(/account_deleted: `Your account is scheduled for deletion[^`]*\$\{OPERATOR\.email\}/);
    expect(auth).toMatch(/planReason !== 'account_inactive' && planReason !== 'account_deleted'\) return NATIVE_COPY\.planInactive/);
  });
  it('walk 7 small: Mark adjourned sits under the hearing details on small phones', () => {
    expect(read('styles/ios-app.css')).toMatch(/@media \(max-width: 480px\) \{\s*html\.ios-app \.cs-line:has\(> \.cs-line-end > \.btn\) \{ flex-wrap: wrap; row-gap: 8px; \}/);
  });
  it('review 1230 (2): sheet focus works for kept-mounted sheets; deletion has no dead cancel; API side', () => {
    const modal = read('components/Modal.tsx');
    expect(modal).toMatch(/if \(!open \|\| !rendered \|\| !isIOSUI\(\)\) return;/);
    expect(modal).toMatch(/\}, \[open, rendered\]\);/);
    expect(modal).toMatch(/const useIsoLayoutEffect = typeof window === 'undefined' \? useEffect : useLayoutEffect;/);
    const settings = read('views/SettingsView.tsx');
    expect(settings).not.toMatch(/Cancel deletion|useCancelDeletion/);
    const banner = read('components/DeletionScheduledBanner.tsx');
    expect(banner).not.toMatch(/Cancel deletion|useCancelDeletion|You can cancel/);
    expect(banner).toMatch(/To cancel, write\s+to \{OPERATOR\.email\} before then\./);
    expect(read('styles/ios-app.css')).toMatch(/> \.cs-line-end \{ margin-left: 48px; \}/);
    const api = (p: string) => readFileSync(resolve(__dirname, '../../../../api/src', p), 'utf8');
    expect(api('services/dpdp.service.ts')).toMatch(/await tx`delete from push_subscriptions where user_id = \$\{userId\}::uuid`;/);
    expect(api('services/auth.service.ts')).toMatch(/code: 'account_deleted'/);
  });
  it('walk 8: Diary / court placeholders fit, offline card reopens by itself, small-phone layouts', () => {
    expect(read('components/DiaryAssistantBar.tsx')).toMatch(/placeholder="Ask or log a hearing"/);
    for (const f of ['components/NewCaseModal.tsx', 'components/EditCaseModal.tsx']) {
      expect(read(f)).toMatch(/placeholder="e\.g\. High Court of Madras"/);
    }
    expect(read('components/NewCaseModal.tsx')).toMatch(/placeholder="e\.g\. ABC Traders v\. XYZ"/);
    expect(read('components/OfflineGate.tsx')).toMatch(/if \(online && gate === 'needs-internet'\) setGate\(gateFor\(pathname, false, useAuthStore\.getState\(\)\.signInAgain\)\)/);
    const css = read('styles/ios-app.css');
    expect(css).toMatch(/html\.ios-app \.fm-stage \{ grid-template-columns: 132px minmax\(0, 1fr\) 32px; gap: 10px; \}/);
    expect(css).toMatch(/@media \(max-width: 400px\) \{\s*html\.ios-app \.cs-docs-head \.cs-count \{ flex-basis: 100%; margin-right: 0; \}/);
    expect(read('views/ReviewQueueView.tsx')).not.toMatch(/main Review page/);
  });
  it('walk 9: Draft wording, public deletion page, home state in calculators, no made-up hearing date', async () => {
    expect(read('components/engine/DraftBotModal.tsx')).not.toMatch(/The engine writes/);
    const legal = read('views/LegalView.tsx');
    expect(legal).not.toMatch(/cancel it from the same screen/);
    expect(legal).toMatch(/to cancel before then, email \{mail\}/);
    const { matchStateCode } = await import('../../views/CalculatorsView');
    const states = [{ stateCode: 'MH', stateName: 'Maharashtra' }, { stateCode: 'TN', stateName: 'Tamil Nadu' }];
    expect(matchStateCode(states, 'Tamil Nadu')).toBe('TN');
    expect(matchStateCode(states, ' tn ')).toBe('TN');
    expect(matchStateCode(states, 'Kerala')).toBeUndefined();
    expect(matchStateCode(states, null)).toBeUndefined();
    expect(read('components/NewCaseModal.tsx')).toMatch(/const \[next, setNext\] = useState<string>\(''\);/);
    expect(read('views/BillingView.tsx')).not.toMatch(/\?\? 'Plan & billing'/);
  });
  it('walk 10: banner cards use readable text; Diary field has room on small phones', () => {
    const css = read('styles/ios-app.css');
    expect(css).toMatch(/background: var\(--ios-cell\) !important;[\s\S]{0,200}color: var\(--text-primary\) !important;/);
    expect(css).toMatch(/@media \(max-width: 400px\) \{\s*html\.ios-app \.ct-assist-form \.ct-icon-tile \{ display: none; \}/);
  });
  it('walk 10: Document Vault type chips only when there is a real choice', () => {
    const v = read('views/DocumentsView.tsx');
    expect(v).toMatch(/const showChips = chip !== 'all' \|\| chipRowKept \|\| \(usefulChips\.length >= 2 && narrows\);/);
    expect(v).toMatch(/onClick=\{\(\) => \{ setChip\(c\.id\); setChipRowKept\(true\); \}\}/);
    expect(v).toMatch(/setFolder\(f\.id\); setShowBin\(false\); setChipRowKept\(false\);/);
    expect(v).toMatch(/\{showChips && \(\s*<div className="fm-chips"/);
    expect(v).toMatch(/CHIPS\.filter\(\(c\) => !c\.test \|\| \(chipHits\[c\.id\] \?\? 0\) > 0 \|\| chip === c\.id\)/);
  });
  it('walk 10: format names wrap to two lines instead of being cut on small phones', () => {
    const v = read('views/FormatsView.tsx');
    expect(v).toMatch(/WebkitLineClamp: 2, WebkitBoxOrient: 'vertical'/);
    expect(v).not.toMatch(/textOverflow: 'ellipsis', whiteSpace: 'nowrap' \}\}>\{f\.title\}/);
  });
  it('walk 10: iPhone pager shows Prev, the current page and Next on one line', () => {
    expect(read('components/Pagination.tsx')).not.toMatch(/className="pagination"/);
    expect(read('styles/ios-screens.css')).toMatch(/html\.ios-app nav\[aria-label="Pagination"\] \.btn \{ min-width: 44px; \}/);
    expect(read('styles/ios-screens.css')).not.toMatch(/pagination-pages > button\[aria-label/);
    expect(read('components/Pagination.tsx')).toMatch(/const narrow = useMediaQuery\('\(max-width: 430px\)'\) && isIOSUI\(\);/);
  });
  it('validation: credits bar has a valid range when the allowance is 0 or a value is not a number', () => {
    const v = read('components/DraftMeter.tsx');
    expect(v).toMatch(/const scale = Math\.max\(Number\.isFinite\(total\) \? total : 0, left, 1\);/);
    expect(v).toMatch(/aria-valuemax=\{scale\}\s*aria-valuenow=\{left\}/);
  });
  it('walk 10: case Hearings tab has one add button on iPhone', () => {
    expect(read('components/case/CaseTabs.tsx')).toMatch(/action=\{<span className="cs-tab-add">\{addBtn\}<\/span>\}/);
    expect(read('styles/ios-app.css')).toMatch(/html\.ios-app \.cs-tab-add \{ display: none; \}/);
    expect(read('views/CaseDetailView.tsx')).toMatch(/<Icon name="plus" size=\{14\} \/> Add hearing date/);
  });
  it('walk 10: Cases section count keeps its space after the dot', () => {
    expect(read('styles/ios-screens.css')).toMatch(/html\.ios-app \.cs-section-count::before \{ content: '·\\00a0'; \}/);
  });
  it('validation: compact iPhone pager marks every skipped run with …', async () => {
    const { compactNumbers } = await import('../../components/Pagination');
    expect(compactNumbers(1, 1)).toEqual([1]);
    expect(compactNumbers(1, 2)).toEqual([1, 2]);
    expect(compactNumbers(2, 2)).toEqual([1, 2]);
    expect(compactNumbers(1, 3)).toEqual([1, '…', 3]);
    expect(compactNumbers(2, 3)).toEqual([1, 2, 3]);
    expect(compactNumbers(4, 7)).toEqual([1, '…', 4, '…', 7]);
    expect(compactNumbers(2, 9)).toEqual([1, 2, '…', 9]);
    expect(compactNumbers(8, 9)).toEqual([1, '…', 8, 9]);
    expect(compactNumbers(9, 9)).toEqual([1, '…', 9]);
    expect(compactNumbers(5, 3)).toEqual([1, '…', 3]);
    expect(compactNumbers(0, 3)).toEqual([1, '…', 3]);
  });
  it('walk 11: Add hearing does not pre-fill a date that is already a posted hearing', () => {
    const v = read('views/CaseDetailView.tsx');
    expect(v).toMatch(/const nextIsPosted = \(timeline\.data \?\? \[\]\)\.some\(/);
    expect(v).toMatch(/defaultDate=\{c\.next && !nextIsPosted \? c\.next : undefined\}/);
  });
  it('walk 11: calculators fall back to the state of the firm\'s courts', async () => {
    const { stateOfCourt, stateFromCourts } = await import('../court-state');
    expect(stateOfCourt('Metropolitan Magistrate Court, Chennai')).toBe('Tamil Nadu');
    expect(stateOfCourt('Madras High Court')).toBe('Tamil Nadu');
    expect(stateOfCourt('Bombay High Court')).toBe('Maharashtra');
    expect(stateOfCourt('High Court of Kerala at Ernakulam')).toBe('Kerala');
    expect(stateOfCourt('City Civil Court, Bengaluru')).toBe('Karnataka');
    expect(stateOfCourt('Saket District Court')).toBe('Delhi');
    expect(stateOfCourt('Family Court')).toBeUndefined();
    expect(stateOfCourt(null)).toBeUndefined();
    expect(stateFromCourts(['Madras High Court', 'Bombay High Court', 'City Civil Court, Chennai', 'Family Court'])).toBe('Tamil Nadu');
    expect(stateFromCourts(['Family Court'])).toBeUndefined();
    // A state named outright beats a city word; multi-state courts say nothing.
    expect(stateOfCourt('District Court, Bilaspur, Himachal Pradesh')).toBe('Himachal Pradesh');
    expect(stateOfCourt('Civil Court, Aurangabad, Bihar')).toBe('Bihar');
    expect(stateOfCourt('Devbhumi Dwarka District Court, Gujarat')).toBe('Gujarat');
    expect(stateOfCourt('Kota, Chhattisgarh')).toBe('Chhattisgarh');
    expect(stateOfCourt('High Court of Bombay at Goa')).toBe('Goa');
    expect(stateOfCourt('Andhra Pradesh High Court, Hyderabad')).toBe('Andhra Pradesh');
    expect(stateOfCourt('Supreme Court of India, New Delhi')).toBeUndefined();
    expect(stateOfCourt('Punjab and Haryana High Court')).toBeUndefined();
    expect(stateOfCourt('Gauhati High Court, Kohima Bench')).toBeUndefined();
    expect(stateOfCourt('National Consumer Disputes Redressal Commission, New Delhi')).toBeUndefined();
    expect(stateOfCourt('Delhi High Court')).toBe('Delhi');
    expect(stateOfCourt('NCDRC, New Delhi')).toBeUndefined();
    expect(stateOfCourt('NCLAT New Delhi')).toBeUndefined();
    expect(stateOfCourt('Punjab-Haryana High Court')).toBeUndefined();
    expect(stateOfCourt('Guwahati High Court')).toBeUndefined();
    expect(stateOfCourt('Kohima Bench, Gauhati HC')).toBeUndefined();
    expect(stateOfCourt('Gauhati H.C.')).toBeUndefined();
    expect(stateOfCourt('High Court of Gauhati')).toBeUndefined();
    expect(stateOfCourt('NGT (Principal Bench), New Delhi')).toBeUndefined();
    expect(stateOfCourt('Principal Bench, NGT, New Delhi')).toBeUndefined();
    expect(stateOfCourt('Chief Judicial Magistrate, Kamrup')).toBe('Assam');
    expect(stateOfCourt('Family Court, Bandra')).toBe('Maharashtra');
    expect(stateOfCourt('Calcutta High Court, Esplanade Row West, Kolkata')).toBe('West Bengal');
    expect(stateOfCourt('Gauhati H.C')).toBeUndefined();
    expect(stateOfCourt('Guwahati HCL office')).toBe('Assam');
    expect(stateOfCourt('High Court at Gauhati')).toBeUndefined();
    expect(stateOfCourt('District Court, Udaipur')).toBe('Rajasthan');
    expect(stateOfCourt('National Green Tribunal, Principal Bench, New Delhi')).toBeUndefined();
    expect(stateOfCourt('District Court, Guwahati')).toBe('Assam');
    expect(stateOfCourt('National Company Law Tribunal, Chennai')).toBe('Tamil Nadu');
    expect(stateOfCourt('High Court of Sikkim')).toBe('Sikkim');
    expect(stateOfCourt('Udaipur, Tripura')).toBe('Tripura');
    expect(stateOfCourt('District Court, Chandigarh')).toBe('Chandigarh');
    expect(stateOfCourt('Tamil-Nadu State Consumer Commission')).toBe('Tamil Nadu');
    const v = read('views/CalculatorsView.tsx');
    expect(v).toMatch(/const cases = useCases\(undefined, \{ enabled: profile\.isSuccess && !fromProfile \}\);/);
    expect(v).toMatch(/\?\? matchStateCode\(states, stateFromCourts\(\(cases\.data \?\? \[\]\)\.map\(\(c\) => c\.court\)\)\)/);
  });
  it('walk 11: sheet footer covers the real bottom inset; plain labels', () => {
    expect(read('styles/globals.css')).toMatch(/bottom: calc\(-1 \* max\(28px, env\(safe-area-inset-bottom\)\)\);/);
    expect(read('components/EditCaseModal.tsx')).toMatch(/<Field label="COURT">/);
    expect(read('components/EditCaseModal.tsx')).not.toMatch(/COURT LEVEL|court level/);
    const cd = read('views/ClientDetailView.tsx');
    expect(cd).not.toMatch(/Linked by client name|Last contact: none yet/);
    expect(cd).toMatch(/note=\{nextHearing \? 'Soonest of their cases' : 'None upcoming'\}/);
    expect(read('styles/ios-app.css')).toMatch(/html\.ios-app \.ct-cal-nav \.ct-cal-export \{ display: none; \}/);
  });
  it('walk 11: the credits label never starts a line with the reset date dot', async () => {
    const { creditMeterLabel } = await import('../../components/DraftMeter');
    const label = creditMeterLabel({ balance: 140, allowance: 150, usedThisCycle: 10, topup: 0, resetsAt: '2027-01-01T12:00:00Z' });
    expect(label).toMatch(/month\u00a0· resets 1\u00a0Jan$/);
  });
  it('walk 11: Clause Bank says no "0 categories" over its chips', () => {
    expect(read('views/ClausesView.tsx')).toMatch(/\$\{grouped\.size > 0 \? ` · \$\{grouped\.size\}/);
  });
  it('walk 11: iPhone large titles balance their two lines', () => {
    expect(read('styles/ios-screens.css')).toMatch(/color: var\(--text-primary\);\s*\/\*[^*]*\*\/\s*text-wrap: balance;\s*\}\s*html\.ios-app \.page-header-desc/);
  });
  it('walk 11: Limitation has no row of zero filters when there are no deadlines', () => {
    expect(read('views/LimitationView.tsx')).toMatch(/\{\(isLoading \|\| isError \|\| sorted\.length > 0 \|\| filter !== 'all'\) && \(\s*<div className="ct-toolbar">/);
  });
  it('walk 11: an empty archive shows no zero filters, and "1 matter"', () => {
    const v = read('views/ArchiveView.tsx');
    expect(v).toMatch(/\{\(isLoading \|\| isError \|\| archive\.length > 0 \|\| filter !== 'all' \|\| query !== ''\) && \(\s*<div className="fm-toolbar">/);
    expect(v).toMatch(/archive\.length === 1 \? 'matter' : 'matters'/);
  });
  it('walk 11: an empty physical register shows no zero filters, and "1 document"', () => {
    const v = read('views/PhysicalDocsView.tsx');
    expect(v).toMatch(/\{!\(register\.isSuccess && \(allItems\?\.length \?\? 0\) === 0 && filter === 'all'\) && \(\s*<div className="fm-chips"/);
    expect(v).toMatch(/const register = usePhysicalDocuments\(\);/);
    expect(v).toMatch(/items\.length === 1 \? 'document' : 'documents'/);
  });
  it('walk 11: Filings buttons look like buttons and use the plus icon', () => {
    const v = read('components/efiling/FilingsList.tsx');
    expect(v).toMatch(/<Icon name="plus" size=\{12\} \/> New filing/);
    expect(v).not.toMatch(/>\+ New filing</);
    expect(v).not.toMatch(/btn btn-ghost btn-sm" disabled=\{run\.isPending\}/);
  });
  it('walk 12: the court-fee note cites the Act, never internal research notes', () => {
    const old = 'Tamil Nadu Court-fees and Suits Valuation (Amendment) Act, 2017 (Act 6 of 2017), substituting Schedule I Article 1 of the Tamil Nadu Court-Fees and Suits Valuation Act 1955. Figure corrected 2026-10-14 via cited multi-source research against the primary Gazette bill text (prsindia.org) - pending final advocate sign-off before verified:true.';
    expect(citationText(old)).toBe('Tamil Nadu Court-fees and Suits Valuation (Amendment) Act, 2017 (Act 6 of 2017), substituting Schedule I Article 1 of the Tamil Nadu Court-Fees and Suits Valuation Act 1955');
    expect(citationText('Bombay Court Fees Act 1959 (Maharashtra)')).toBe('Bombay Court Fees Act 1959 (Maharashtra)');
    expect(citationText('')).toBe('the court schedule');
    const fees = readFileSync(resolve(__dirname, '../../../../api/src/data/state-fees.json'), 'utf8');
    expect(fees).not.toMatch(/sign-off|verified:true|multi-source research/);
    expect(read('views/CalculatorsView.tsx')).toMatch(/Confirm with \{citationText\(verification\.source\)\} before filing\./);
  });
  it('walk 12: Today tiles and the case "Next date" label keep inverse colours on iPhone', () => {
    const css = read('styles/ios-screens.css');
    expect(css).toMatch(/html\.ios-app\[data-ui='chambers'\] \.adv-dateblock\.is-today \{ background: var\(--text-primary\); color: var\(--bg-base\); \}/);
    expect(css).toMatch(/html\.ios-app\[data-ui='chambers'\] \.cs-hero \.cs-next\.is-today \.adv-eyebrow \{ color: var\(--bg-base\); opacity: 0\.75; \}/);
    const v = read('views/AdvocateDashboardView.tsx');
    expect(v).toMatch(/\{isToday && !isIOSUI\(\) \? 'Today' :/);
    expect(v).toMatch(/\{isToday && isIOSUI\(\) && <span className="sr-only">Today, <\/span>\}\s*<span className="adv-dateblock-m">/);
  });
  it('walk 12: task avatars show initials, and the status menu names the current column', () => {
    expect(avatarLetters('Arjun Mehta')).toBe('AM');
    expect(avatarLetters('Priya Ravi Kumar')).toBe('PK');
    expect(avatarLetters('am')).toBe('AM');
    expect(avatarLetters('Gautam')).toBe('GA');
    expect(avatarLetters(null)).toBe('');
    const v = read('views/TasksView.tsx');
    expect(v).not.toMatch(/className="avatar"[^>]*>\{t\.assignee\}/);
    expect(v).toMatch(/c\.id === col\.id \? `Status: \$\{c\.label\}` : `Move to \$\{c\.label\}`/);
  });
  it('walk 12: a draft is never titled by a bracketed gap', () => {
    expect(shownName({ name: '[advocate name to be provided]', type: 'Legal notice', case: 'ABC v. XYZ' })).toBe('Legal notice · ABC v. XYZ');
    expect(shownName({ name: '[x]', type: 'Draft', case: '' })).toBe('Draft');
    expect(shownName({ name: '[x]', type: '', case: '' })).toBe('Untitled draft');
    // Unfiled drafts are listed with case "-": no "· -" tail.
    expect(shownName({ name: '[Name]', type: 'Legal notice', case: '-' })).toBe('Legal notice');
    expect(isOnlyGap('**[Name]**')).toBe(true);
    expect(isOnlyGap('[Date]  [Place]')).toBe(true);
    expect(isOnlyGap('[Name], Advocate')).toBe(false);
    expect(placeholderName('[ ]:', 'Bail application')).toBe('Bail application');
    expect(safeFileName('Notice · 12/2024')).toBe('Notice · 12-2024');
    expect(read('hooks/useDrafts.ts')).toMatch(/placeholderName\(d\.title, d\.docType, d\.matter\)/);
    expect(read('components/shell/CmdK.tsx')).toMatch(/label: placeholderName\(d\.title, d\.docType\)/);
    expect(read('components/DocumentViewerModal.tsx')).toMatch(/`\$\{safeFileName\(doc\.name\)\}\.pdf`/);
    expect(read('components/DocumentViewerModal.tsx')).toMatch(/fileName: safeFileName\(data\?\.fileName \|\| doc\.name\)/);
    expect(read('views/DraftingView.tsx')).toMatch(/`Loaded: \$\{placeholderName\(d\.title, d\.docType, d\.matter\)\}`/);
    const doc = { name: 'Bail', type: 'Draft', case: 'ABC' };
    expect(withShownName(doc)).toBe(doc);
    const hooks = read('hooks/useDocuments.ts');
    expect(hooks).toMatch(/select: \(r\) => r\.items\.map\(withShownName\)/);
    expect(hooks).toMatch(/select: withShownName,/);
    expect(hooks).toMatch(/items: r\.items\.map\(withShownName\)/);
    expect(shownName({ name: 'Bail application', type: 'Draft', case: 'ABC' })).toBe('Bail application');
    const svc = readFileSync(resolve(__dirname, '../../../../api/src/services/drafts.service.ts'), 'utf8');
    expect(svc).toMatch(/find\(\(l\) => l\.trim\(\) && !isOnlyGap\(l\)\)/);
  });
  it('walk 12: the Next 7 days tile matches the list it opens and says how many are today', () => {
    const v = read('views/CasesListView.tsx');
    expect(v).toMatch(/label: 'Next 7 days', value: stats\.week\.length,/);
    expect(v).toMatch(/`Plus \$\{stats\.todayCount\} in court today`/);
    expect(v).toMatch(/return n !== null && n >= 1 && n <= 7;/);
    expect(v).toMatch(/const todayCount = open\.filter\(\(c\) => daysUntil\(c\.next, today\) === 0\)\.length;/);
  });
  it('walk 12: New matter and Edit both say COURT', () => {
    expect(read('components/NewCaseModal.tsx')).toMatch(/<Field label="COURT" hint=/);
    expect(read('components/NewCaseModal.tsx')).not.toMatch(/COURT LEVEL/);
  });
  it('walk 12: no regex lookbehind in app code (iOS 15.0-16.3 WebKit cannot parse it)', () => {
    const root = resolve(__dirname, '../..');
    const bad: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const full = resolve(dir, f);
        if (statSync(full).isDirectory()) { if (f !== '__tests__' && f !== 'node_modules') walk(full); continue; }
        if (!/\.(ts|tsx)$/.test(f)) continue;
        if (/\(\?<[=!]/.test(readFileSync(full, 'utf8'))) bad.push(full);
      }
    };
    walk(root);
    expect(bad).toEqual([]);
  });
  it('walk 12: the printed fee report cites the Act the same way', () => {
    expect(citationText('', 'state schedule')).toBe('state schedule');
    expect(read('views/CalculatorsView.tsx')).toMatch(/escapeReportHtml\(citationText\(verification\.source, 'state schedule'\)\)/);
  });
  it('walk 12: credits read 188½ everywhere', () => {
    expect(creditAmount(188.5)).toBe('188½');
    expect(creditAmount(0.5)).toBe('½');
    expect(creditAmount(200)).toBe('200');
    expect(creditAmount(-0.5)).toBe('-½');
    expect(read('components/shell/MorePage.tsx')).toMatch(/`\$\{creditAmount\(credits\.data\.balance\)\} left`/);
    expect(read('components/shell/Sidebar.tsx')).toMatch(/`\$\{creditAmount\(credits\.data\.balance\)\} left`/);
  });
  it('walk 12: one way of writing "35 min ago"', () => {
    for (const f of ['components/CaseNotesPanel.tsx', 'views/TitleReportsView.tsx']) {
      const v = read(f);
      expect(v).toMatch(/return timeAgo\(iso\);/);
      expect(v).not.toMatch(/m ago`/);
    }
  });
  it('walk 12: small wording and layout polish', () => {
    expect(read('views/CalendarView.tsx')).toMatch(/`\$\{upcoming\.length\} ahead this month`/);
    expect(read('components/NeedsFeature.tsx')).toMatch(/description=\{NO_ACCESS_COPY\}/);
    expect(read('components/case/CaseTabs.tsx')).toMatch(/Due \{fmtDay\(t\.due\)\} · \{t\.assigneeName \?\? t\.assignee\}/);
    expect(read('styles/ios-screens.css')).toMatch(/@media \(max-width: 767px\) \{\s*html\.ios-app\[data-ui='chambers'\] \.cm-filters \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
    expect(read('styles/chambers/clients.css')).toMatch(/\.cm-toolbar \{ flex-direction: column; align-items: stretch; flex-wrap: nowrap; \}/);
    expect(read('views/DiaryView.tsx')).toMatch(/\{\(isLoading \|\| isError \|\| entries\.length > 0 \|\| filter !== 'all'\) && \(\s*<div className="ct-toolbar">/);
    expect(read('views/ClausesView.tsx')).toMatch(/clauses\.length === 0 \? ' is-empty-bank' : ''/);
    expect(read('styles/chambers/ai.css')).toMatch(/\.ai-clauses-grid\.is-empty-bank \.ai-clauses-rail \{ display: none; \}/);
    const calc = read('views/CalculatorsView.tsx');
    expect(calc).toMatch(/value > 0 && <span className="tabular">₹\{formatINR\(value\)\} · <\/span>/);
    expect(calc).toMatch(/consideration > 0 && <span className="tabular">₹\{formatINR\(consideration\)\} · <\/span>/);
  });
  it('walk 13 (Pro): drafts never say SENT, one hour style, next 7 days wording, curly quotes', () => {
    expect(statusFor({ type: 'Notice u/s 138 NI Act', kind: 'draft' }).label).toBe('Draft');
    expect(statusFor({ type: 'Legal notice', kind: undefined }).label).toBe('Notice');
    expect(formatRelativeTime('2026-12-30T02:00:00Z', Date.parse('2026-12-30T10:00:00Z'))).toBe('8 h ago');
    expect(read('components/MyDraftsModal.tsx')).toMatch(/return timeAgo\(iso\) \|\| iso\.slice\(0, 10\);/);
    const home = read('views/AdvocateDashboardView.tsx');
    expect(home).toMatch(/\{week\.length\} in the next 7 days/);
    expect(home).not.toMatch(/more this week/);
    expect(read('views/PhysicalDocsView.tsx')).toMatch(/Use \u201cAdd document\u201d to register/);
  });
  it('walk 14: old server labels read like the app, distinct Review icon', () => {
    expect(compactAgo('4h ago')).toBe('4 h ago');
    expect(compactAgo('36m ago')).toBe('36 min ago');
    expect(compactAgo('1d ago')).toBe('yesterday');
    expect(compactAgo('3d ago')).toBe('3 days ago');
    expect(compactAgo('2mo ago')).toBe('2 months ago');
    expect(compactAgo('1y ago')).toBe('a year ago');
    expect(compactAgo('-')).toBe('-');
    expect(compactAgo('just now')).toBe('just now');
    expect(docWhen({ updated: '4h ago' })).toBe('4 h ago');
    const docs = read('views/DocumentsView.tsx');
    expect(docs).toMatch(/'Review'\}: \$\{d\.name\}`\}\s*>\s*<Icon name="review" size=\{13\} \/>/);
    expect(read('views/AdvocateDashboardView.tsx')).toMatch(/No deadlines, objections or overdue tasks\./);
  });
  it('walk 15: offline sheet, Co-Counsel pointer, eCourts wording, plain Title Reports copy', () => {
    const off = read('components/OfflineDialog.tsx');
    expect(off).toMatch(/title=\{phoneOnline \? "Can't reach DifAi" : "You're offline"\}/);
    expect(off).not.toMatch(/payments/);
    const chat = read('components/team-chat/MatterDiscussionPanel.tsx');
    expect(chat).toMatch(/\{canHandOff && d\.canManageMembers && \(teammates\.data\?\.length \?\? 0\) > 1 && ' To change the lead, use \u201cHand off entire case\u201d on the Co-Counsel tab\.'\}/);
    expect(bannerText('offline', false, 0, 0, true)).toBe("Can't reach DifAi. Saved cases open in Court Mode. Check your signal or wait a moment.");
    expect(bannerText('offline', false, 2, 0, true)).toMatch(/^Can't reach DifAi\. Saved cases open in Court Mode\. .*2.* Check your signal or wait a moment\.$/);
    expect(bannerText('offline', false)).toMatch(/Turn on mobile data or Wi-Fi to use everything\./);
    expect(read('components/OfflineGate.tsx')).toMatch(/title=\{phoneOnline \? "Can't reach DifAi" : 'This needs internet'\}/);
    expect(read('components/OfflineGate.tsx')).toMatch(/This page opens by itself once DifAi is reachable\./);
    expect(off).toMatch(/\{phoneOnline \? 'OK' : 'Continue offline'\}/);
    expect(off).toMatch(/\? 'Check your signal or wait a moment\.'/);
    expect(off).toMatch(/const phoneOnline = usePhoneOnline\(\);/);
    expect(chat).not.toMatch(/on the Overview tab/);
    expect(read('views/CaseDetailView.tsx')).toMatch(/Not connected to eCourts/);
    expect(read('views/TitleReportsView.tsx')).not.toMatch(/deliverable|synthesises/);
  });
  it('walk 16: readable dates in Needs attention, plain Applications empty state, no payments in the welcome note', () => {
    const dec31 = new Date(2026, 11, 31, 12);
    expect(readableDates('ABC v. XYZ · was due 2026-12-30', dec31)).toBe('ABC v. XYZ · was due 30\u00a0Dec');
    expect(readableDates('Vakalat · due 2027-01-08', dec31)).toBe('Vakalat · due 8\u00a0Jan 2027');
    expect(readableDates('Case 2026-13-40 stays', dec31)).toBe('Case 2026-13-40 stays');
    expect(readableDates('No date here')).toBe('No date here');
    expect(read('views/AdvocateDashboardView.tsx')).toMatch(/readableDates\(it\.detail\)/);
    expect(read('components/dashboard/DashboardKpis.tsx')).toMatch(/readableDates\(it\.detail\)/);
    expect(read('components/ApplicationsPanel.tsx')).toMatch(/No applications yet\./);
    expect(read('store/notifications.ts')).not.toMatch(/payments/);
    expect(read('components/case/CaseTabs.tsx')).toMatch(/title="Expenses for this case"/);
    expect(read('views/EfilingView.tsx')).toMatch(/className="btn btn-sm" onClick=\{\(\) => setOffline\(true\)\}>Prepare without signing in/);
  });
  it('walk 17: Home in search on iPhone, two-line Needs attention line', () => {
    expect(read('components/shell/CmdK.tsx')).toMatch(/label: ios && i\.id === 'dashboard' \? 'Home' : i\.label,/);
    expect(read('styles/ios-screens.css')).toMatch(/html\.ios-app #attention \.adv-row-sub \{ white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; \}/);
  });
  it('walk 17: overdue case tasks, plain wording, no repeated Optional on New matter', () => {
    expect(read('components/case/CaseTabs.tsx')).toMatch(/\{taskOverdue\(t\.due, isDone, localToday\(\)\) && <span className="cs-status is-ink">Overdue<\/span>\}/);
    expect(taskOverdue('2026-12-30', false, '2026-12-31')).toBe(true);
    expect(taskOverdue('2026-12-31', false, '2026-12-31')).toBe(false);
    expect(taskOverdue('2026-12-30', true, '2026-12-31')).toBe(false);
    expect(taskOverdue('', false, '2026-12-31')).toBe(false);
    expect(taskOverdue(null, false, '2026-12-31')).toBe(false);
    expect(read('components/efiling/FilingsList.tsx')).toMatch(/You get an update after each check, and a notification once it is registered\./);
    expect(read('views/MockArgumentsView.tsx')).toMatch(/Start a practice session against opposing counsel\./);
    expect(read('views/ResearchView.tsx')).toMatch(/Applies to your next search/);
    expect(read('components/NewCaseModal.tsx')).not.toMatch(/hint="Optional:|'Optional: with/);
  });
  it('walk 18: offline lists never claim zero, one result, lock title font', () => {
    const lim = read('views/LimitationView.tsx');
    expect(lim).toMatch(/const unreached = offline && data === undefined;/);
    expect(lim).toMatch(/const isError = loadError \|\| unreached;/);
    expect(lim).toMatch(/\{isLoading \|\| isError \? '–' : k\.value\}/);
    const fm = read('views/FormatsView.tsx');
    expect(fm).toMatch(/library\.isSuccess && forms\.length > 0 \?/);
    expect(fm).toMatch(/savedOnly\(\) \? 'Formats are saved on this phone while you are online\./);
    expect(read('components/shell/CmdK.tsx')).toMatch(/\{filtered\.length === 1 \? 'result' : 'results'\}/);
    expect(read('styles/ios-screens.css')).toMatch(/html\.ios-app \.app-lock-title \{ font-family: inherit;/);
    expect(bannerText('offline', false)).toMatch(/^Offline\. Saved cases open in Court Mode\./);
  });
});
