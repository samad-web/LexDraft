import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: { isPluginAvailable: () => false },
  SystemBars: { setStyle: vi.fn(() => Promise.resolve()) },
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' },
}));
vi.mock('@/store/ui', () => ({ useUIStore: { getState: vi.fn(), subscribe: vi.fn() } }));

import { keyboardOpenNow } from '../ios-ui';

// iPhone check 2026-12-30: with the keyboard up, sheets went under the clock,
// Save / Cancel covered the field and the web ^ v Done bar showed. Build >= 6
// carries @capacitor/keyboard: the WebView shrinks above the keyboard.
const web = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');

describe('iOS keyboard plugin', () => {
  it('with the plugin, only its events say the keyboard is up (heights match after the resize)', () => {
    expect(keyboardOpenNow(true, true, 500, 500, true)).toBe(true);
    expect(keyboardOpenNow(true, false, 874, 500, true)).toBe(false);
  });
  it('without the plugin (builds 3-5), the old measurement still decides', () => {
    expect(keyboardOpenNow(false, false, 874, 500, true)).toBe(true);
    expect(keyboardOpenNow(false, true, 874, 874, false)).toBe(false);
  });
  it('config resizes the WebView natively; the dependency and the iOS package are in', () => {
    expect(web('capacitor.config.ts')).toMatch(/Keyboard: \{\s*resize: 'native',\s*\}/);
    expect(JSON.parse(web('package.json')).dependencies['@capacitor/keyboard']).toMatch(/^\^8\./);
    expect(web('ios/App/CapApp-SPM/Package.swift')).toMatch(/\.product\(name: "CapacitorKeyboard", package: "CapacitorKeyboard"\)/);
  });
  it('the app follows the plugin window events and un-pins the sheet footer while typing', () => {
    const ui = web('src/lib/ios-ui.ts');
    expect(ui).toMatch(/Capacitor\.isPluginAvailable\('Keyboard'\)/);
    expect(ui).toMatch(/addEventListener\('keyboardWillShow'/);
    expect(ui).toMatch(/addEventListener\('keyboardWillHide'/);
    expect(web('src/styles/ios-app.css')).toMatch(/html\.ios-app\.kb-open \.modal-footer \{\s*position: static;/);
  });
});
