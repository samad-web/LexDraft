// ProductTour on the iPhone app: tab-bar targets, no keyboard shortcut
// text, and stable step objects (the spotlight effect depends on identity).
import { describe, expect, it } from 'vitest';
import { tourSteps } from '@/components/tour/ProductTour';

describe('tourSteps', () => {
  it('returns the same array on every call (no re-scroll loop)', () => {
    expect(tourSteps(true)).toBe(tourSteps(true));
    expect(tourSteps(false)).toBe(tourSteps(false));
  });

  it('has the same number of steps on both', () => {
    expect(tourSteps(true)).toHaveLength(tourSteps(false).length);
  });

  it('iPhone steps never mention keyboard shortcuts, the sidebar or "dashboard: More"', () => {
    const text = tourSteps(true).map((s) => `${s.title} ${s.body}`).join('\n');
    expect(text).not.toMatch(/Ctrl ?K|computer|sidebar/i);
    expect(text).not.toMatch(/from the dashboard: More/);
  });

  it('iPhone steps point at the tab bar, not the sidebar', () => {
    const targets = tourSteps(true).flatMap((s) => s.targets ?? []);
    expect(targets.some((t) => t.includes('.sidebar'))).toBe(false);
    expect(targets).toContain('.mobile-nav-item[aria-label="Hearings"]');
    expect(targets).toContain('.mobile-nav-item[aria-label="Draft"]');
  });

  it('the website keeps its own text', () => {
    const web = tourSteps(false).map((s) => s.body).join('\n');
    expect(web).toMatch(/Ctrl K/);
  });
});
