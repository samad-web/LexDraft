import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// iPhone app look (owner 2026-12-27: "it should not be like a website"):
// only the iPhone app gets html.ios-app and the edge-to-edge viewport.
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: {}, Directory: {} }));
vi.mock('@capacitor/share', () => ({ Share: {} }));

import { IOS_VIEWPORT, applyIosLook } from '../native';

const SITE_VIEWPORT = 'width=device-width,initial-scale=1';

function fakeDoc() {
  const classes = new Set<string>();
  const meta = { content: SITE_VIEWPORT, setAttribute(_: string, v: string) { this.content = v; } };
  const doc = {
    documentElement: { classList: { add: (c: string) => classes.add(c) } },
    querySelector: (sel: string) => (sel === 'meta[name="viewport"]' ? meta : null),
  } as unknown as Document;
  return { doc, classes, meta };
}

describe('iPhone app look', () => {
  it('iPhone app: ios-app class and edge-to-edge viewport', () => {
    const { doc, classes, meta } = fakeDoc();
    applyIosLook(doc, 'ios');
    expect(classes.has('ios-app')).toBe(true);
    expect(meta.content).toBe(IOS_VIEWPORT);
    expect(IOS_VIEWPORT).toContain('viewport-fit=cover');
  });
  it.each(['android', 'web'])('%s: unchanged', (platform) => {
    const { doc, classes, meta } = fakeDoc();
    applyIosLook(doc, platform);
    expect(classes.size).toBe(0);
    expect(meta.content).toBe(SITE_VIEWPORT);
  });
  it('initNative applies it (after the native-app class)', () => {
    const src = readFileSync(resolve(__dirname, '../native.ts'), 'utf8');
    expect(src).toMatch(/classList\.add\('native-app'\);[\s\S]{0,600}applyIosLook\(document, Capacitor\.getPlatform\(\)\)/);
  });
  it('every rule in ios-app.css is scoped to html.ios-app', () => {
    const css = readFileSync(resolve(__dirname, '../../styles/ios-app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => (m[1] ?? '').split(',').map((s) => s.trim())).filter((s) => s && !s.startsWith('@') && !/^(from|to|[\d.]+%)$/.test(s));
    expect(selectors.length).toBeGreaterThan(5);
    for (const s of selectors) expect(s.startsWith('html.ios-app')).toBe(true);
  });
  it('the stylesheet is loaded by main.tsx', () => {
    expect(readFileSync(resolve(__dirname, '../../main.tsx'), 'utf8')).toContain("import './styles/ios-app.css'");
  });
});
