import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tabScrollLeft } from '../CaseDetailView';

// iPhone check 2026-12-30: opening a case on a later tab (Documents, Bills…)
// left the selected tab off the right edge of the sideways tab strip.
describe('case tab strip', () => {
  it('scrolls right just enough to show a tab past the right edge', () => {
    // strip 358 px wide at scroll 0; tab at 500..590
    expect(tabScrollLeft(0, 358, 500, 90)).toBe(500 + 90 + 16 - 358);
  });
  it('scrolls back left for a tab hidden on the left, never below 0', () => {
    expect(tabScrollLeft(300, 358, 120, 80)).toBe(104);
    expect(tabScrollLeft(300, 358, 4, 80)).toBe(0);
  });
  it('leaves the strip alone when the tab is already visible', () => {
    expect(tabScrollLeft(0, 358, 100, 80)).toBe(0);
  });
  it('the selected tab button carries the reveal ref', () => {
    const src = readFileSync(resolve(__dirname, '../CaseDetailView.tsx'), 'utf8');
    expect(src).toMatch(/ref=\{current === t\.id \? revealActiveTab : undefined\}/);
  });
});
