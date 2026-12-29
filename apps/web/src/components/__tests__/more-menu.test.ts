import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { menuAlign, menuOpensUp } from '../MoreMenu';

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


// Small iPhone 2026-12-30: the case "More actions" list ran under the tab
// bar and its last item ("File online (eFiling)") was cut off.
describe('MoreMenu opens upwards when it does not fit', () => {
  it('a button low on a 667pt phone with a 90pt tab bar opens up', () => {
    expect(menuOpensUp(420, 460, 280, 667, 90)).toBe(true);
  });
  it('enough room below: opens down', () => {
    expect(menuOpensUp(120, 160, 280, 667, 90)).toBe(false);
  });
  it('no more room above than below: stays down; unknown height stays down', () => {
    expect(menuOpensUp(200, 240, 600, 667, 90)).toBe(false);
    expect(menuOpensUp(400, 440, 280, 0)).toBe(false);
  });
  it('CSS flips the list above the button', () => {
    expect(css).toMatch(/\.more-menu-list\.is-up \{ top: auto; bottom: calc\(100% \+ 6px\); \}/);
  });
});
