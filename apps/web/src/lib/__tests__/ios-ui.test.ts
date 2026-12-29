import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// iPhone app shell v2 (owner 2026-12-29: "make it iOS friendly").
vi.mock('@capacitor/core', () => ({
  SystemBars: { setStyle: vi.fn(() => Promise.resolve()) },
  SystemBarsStyle: { Dark: 'DARK', Light: 'LIGHT' },
}));
vi.mock('@/store/ui', () => ({ useUIStore: { getState: vi.fn(), subscribe: vi.fn() } }));

import { IOS_PREVIEW_KEY, iosPreviewRequested, isIOSUI, isKeyboardOpen, statusBarStyleFor } from '../ios-ui';

function memStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('isIOSUI: one switch for CSS and TSX', () => {
  afterEach(() => { delete (globalThis as { document?: unknown }).document; });
  it('follows html.ios-app', () => {
    const classes = new Set<string>();
    (globalThis as { document?: unknown }).document = { documentElement: { classList: { contains: (c: string) => classes.has(c) } } };
    expect(isIOSUI()).toBe(false);
    classes.add('ios-app');
    expect(isIOSUI()).toBe(true);
  });
  it('false without a document (tests, SSR)', () => {
    expect(isIOSUI()).toBe(false);
  });
});

describe('dev-only iOS preview switch', () => {
  it('?ios-preview=1 turns it on and remembers it; =0 forgets it', () => {
    const s = memStorage();
    expect(iosPreviewRequested('?ios-preview=1', s)).toBe(true);
    expect(s.m.get(IOS_PREVIEW_KEY)).toBe('1');
    expect(iosPreviewRequested('', s)).toBe(true);
    expect(iosPreviewRequested('?ios-preview=0', s)).toBe(false);
    expect(iosPreviewRequested('', s)).toBe(false);
  });
  it('off by default', () => {
    expect(iosPreviewRequested('?x=1', memStorage())).toBe(false);
    expect(iosPreviewRequested('', null)).toBe(false);
  });
  it('native.ts only calls it inside an import.meta.env.DEV check (never in production builds)', () => {
    const src = readFileSync(resolve(__dirname, '../native.ts'), 'utf8');
    const fn = src.slice(src.indexOf('function initIosPreview'), src.indexOf('export function initNative'));
    expect(fn).toMatch(/^function initIosPreview\(\): void \{\s*if \(!import\.meta\.env\.DEV\) return;/);
    expect(fn).toContain('iosPreviewRequested(');
    expect(src.match(/iosPreviewRequested\(/g)).toHaveLength(1);
  });
});

describe('keyboard detection (WKWebView keeps the window size; only the visual viewport shrinks)', () => {
  it.each([
    [874, 874, true, false],   // no keyboard
    [874, 538, true, true],    // keyboard up while typing
    [874, 538, false, false],  // viewport smaller but nothing focused (not the keyboard)
    [874, 790, true, false],   // a small accessory bar only
  ])('layout %i, visual %i, focused %s → %s', (layout, visual, focused, open) => {
    expect(isKeyboardOpen(layout, visual, focused)).toBe(open);
  });
});

describe('status bar text follows the theme', () => {
  it('white text on dark, black text on light', () => {
    expect(statusBarStyleFor('dark')).toBe('DARK');
    expect(statusBarStyleFor('light')).toBe('LIGHT');
    expect(statusBarStyleFor(null)).toBe('LIGHT');
  });
});
