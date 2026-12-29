import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { menuAlign } from '../MoreMenu';

// iPhone check 2026-12-30: the case page "More actions" list opened from the
// left edge of a right-hand button on phones and ran off the screen.
const css = readFileSync(resolve(__dirname, '../../styles/globals.css'), 'utf8');

describe('MoreMenu placement', () => {
  it('a button on the right of a 390 px phone opens the list leftwards (right-aligned)', () => {
    expect(menuAlign(290, 90, 390)).toBe('right');
  });
  it('a button on the left opens the list rightwards (left-aligned)', () => {
    expect(menuAlign(16, 90, 390)).toBe('left');
  });
  it('desktop header buttons on the right stay right-aligned; unknown width keeps the default', () => {
    expect(menuAlign(1200, 100, 1440)).toBe('right');
    expect(menuAlign(10, 90, 0)).toBe('right');
  });
  it('no phone rule forces the list to the left any more, and it never gets wider than the screen', () => {
    expect(css).not.toMatch(/@media \(max-width: 640px\) \{ \.more-menu-list \{ right: auto; left: 0; \} \}/);
    expect(css).toMatch(/\.more-menu-list\.is-left \{ right: auto; left: 0; \}/);
    expect(css).toMatch(/\.more-menu-list \{ max-width: calc\(100vw - 24px\); \}/);
  });
});
