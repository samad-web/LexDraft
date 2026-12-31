import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// iPhone simulator check 2026-12-30: offline strip over the clock, dialog
// titles under the clock with the keyboard open, Terms page header under the
// clock, and keyboard-key hints in the search panel.
const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const iosCss = read('styles/ios-app.css');
const globals = read('styles/globals.css');

describe('iPhone layout fixes (2026-12-30)', () => {
  it('offline strip: sticky from a class (so CSS can move it), below the nav bar in the app', () => {
    const banner = read('components/OfflineBanner.tsx');
    expect(banner).toMatch(/className="offline-banner"/);
    expect(banner).not.toMatch(/position: 'sticky'/);
    expect(globals).toMatch(/\.offline-banner \{ position: sticky; top: 0; z-index: 60; \}/);
    expect(iosCss).toMatch(/html\.ios-app \.main:has\(> \.ios-navbar\) > \.offline-banner \{ top: calc\(44px \+ var\(--safe-top\)\); \}/);
  });

  it('keyboard open: dialogs follow the visible area and stay clear of the clock', () => {
    expect(iosCss).toMatch(/html\.ios-app\.kb-open \.modal-overlay \{[^}]*top: var\(--vv-top, 0px\);[^}]*height: var\(--vv-height, 100%\);/);
    expect(iosCss).toMatch(/html\.ios-app\.kb-open \.modal-shell \{[^}]*max-height: calc\(var\(--vv-height, 100vh\) - var\(--safe-top\) - 8px\);/);
    const ui = read('lib/ios-ui.ts');
    expect(ui).toMatch(/setProperty\('--vv-top'/);
    expect(ui).toMatch(/setProperty\('--vv-height'/);
    expect(ui).toMatch(/vv\.addEventListener\('scroll', track\)/);
  });

  it('legal pages start below the clock; search hides keyboard-key hints', () => {
    expect(iosCss).toMatch(/html\.ios-app \.legal-page \{ padding-top: var\(--safe-top\); \}/);
    expect(iosCss).toMatch(/html\.ios-app \.cmdk-keyhint \{ display: none; \}/);
    const cmdk = read('components/shell/CmdK.tsx');
    expect(cmdk.match(/cmdk-keyhint/g)?.length).toBe(3);
  });

  it('touch wording: no "Click", "in your browser" or drag-only text on these screens', () => {
    expect(read('components/DayHearingsModal.tsx')).not.toMatch(/'Click any hearing/);
    expect(read('views/CauseListView.tsx')).not.toMatch(/'Click a hearing/);
    expect(read('views/ContractReviewView.tsx')).not.toMatch(/extracted in your browser/);
    expect(read('views/LeadsView.tsx')).not.toMatch(/Drop a card here/);
    expect(read('views/PhysicalDocsView.tsx')).not.toMatch(/'Click "Add document"/);
    expect(read('components/FormatPickerModal.tsx')).not.toMatch(/description="Click a format/);
    expect(read('views/MockArgumentsView.tsx')).toMatch(/Capacitor\.isNativePlatform\(\)\s*\n\s*\? 'Open your phone’s Settings, find DifAi, turn on Microphone, then try again\.'/);
  });
});

describe('iPhone date boxes (2026-12-30 round 2)', () => {
  it('date / time inputs never grow past their column', () => {
    expect(iosCss).toMatch(/html\.ios-app input\[type='date'\],[\s\S]*?\{\s*max-width: 100%;\s*min-width: 0;\s*box-sizing: border-box;[\s\S]*?-webkit-appearance: none;/);
    expect(iosCss).toMatch(/html\.ios-app \.fm-date-filter \{[^}]*max-width: 100%;/);
  });
});

describe('iPhone caption size (2026-12-30 round 2)', () => {
  it('the smallest captions are 11px in the app', () => {
    const screens = read('styles/ios-screens.css');
    expect(screens).toMatch(/html\.ios-app\[data-ui\] \.ai-sec-act \{ font-size: 11px; \}/);
    expect(screens).toMatch(/html\.ios-app \.adv-dateblock-m,\s*\nhtml\.ios-app \.cs-diary-kind,/);
  });
});

describe('iPhone disabled buttons (2026-12-30 round 3)', () => {
  it('disabled primary buttons use the iOS system fill in both themes', () => {
    const screens = read('styles/ios-screens.css');
    expect(screens).toMatch(/html\.ios-app \.btn-primary:disabled \{\s*opacity: 1;\s*background: rgba\(118, 118, 128, 0\.12\);/);
    expect(screens).toMatch(/html\.ios-app\[data-theme='dark'\] \.btn-primary:disabled \{\s*background: rgba\(118, 118, 128, 0\.24\);/);
  });
});

describe('Limitation filters on iPhone (run 52613535853)', () => {
  it('short labels in the app so four segments fit a small phone; the website keeps the day ranges', () => {
    const v = read('views/LimitationView.tsx');
    expect(v).toMatch(/\{ id: 'safe', label: 'Upcoming \(>30d\)', short: 'Upcoming' \}/);
    expect(v).toMatch(/\{ios \? f\.short : f\.label\}/);
  });
});

describe('iPhone sheets on the bottom edge (run 52613535853)', () => {
  it('phone sheets are pushed to the bottom (margin-top auto), not centred', () => {
    expect(iosCss).toMatch(/@media \(max-width: 640px\) \{\s*html\.ios-app \.modal-shell \{ margin: auto 0 0; \}/);
  });
});
