import { describe, expect, it } from 'vitest';
import { applyPageTheme, wireThemeButton } from './page-theme.mjs';
import { PAGES } from './pages.mjs';
import { render404, renderPage } from './render.mjs';

const published = PAGES.filter((p) => !p.draft);

function fakeWindow(saved) {
  const attrs = {}, meta = { content: '#fafafa' }, store = { ...(saved ? { 'difai-page-theme': saved } : {}) }, on = {}, label = {};
  const btn = { hidden: true, setAttribute: (k, v) => { label[k] = v; }, addEventListener: (k, f) => { on[k] = f; } };
  return {
    attrs, meta, store, btn, label, click: () => on.click(),
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    document: {
      documentElement: { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } },
      querySelector: () => meta, getElementById: () => btn,
    },
  };
}

describe('light / dark on the static pages', () => {
  it('opens light whatever the device or the app is set to', () => {
    const html = renderPage(published.find((p) => p.kind === 'guide'), published);
    for (const h of [html, render404(published)]) {
      expect(h).not.toContain('prefers-color-scheme');
      expect(h).toContain('<meta name="theme-color" content="#fafafa" />');
      expect(h.match(/id="theme-btn"/g)).toHaveLength(1);
    }
    const w = fakeWindow();
    w.store['lexdraft-ui'] = '{"state":{"theme":"dark"}}';
    applyPageTheme(w);
    expect(w.attrs['data-theme']).toBeUndefined();
  });
  it('the button turns it dark, is remembered, and turns it back', () => {
    const w = fakeWindow();
    wireThemeButton(w);
    expect(w.btn.hidden).toBe(false);
    w.click();
    expect([w.attrs['data-theme'], w.store['difai-page-theme'], w.meta.content, w.label['aria-label']]).toEqual(['dark', 'dark', '#0a0a0a', 'Switch to light theme']);
    const next = fakeWindow(w.store['difai-page-theme']);
    applyPageTheme(next);
    expect(next.attrs['data-theme']).toBe('dark');
    w.click();
    expect([w.attrs['data-theme'], w.store['difai-page-theme'], w.meta.content]).toEqual([undefined, 'light', '#fafafa']);
  });
  it('blocked storage does not break the page', () => {
    const w = fakeWindow();
    w.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    applyPageTheme(w);
    wireThemeButton(w);
    w.click();
    expect(w.attrs['data-theme']).toBe('dark');
  });
});
