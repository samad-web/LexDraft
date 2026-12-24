// demo page fixes (2026-12-24): "Book a guided demo" opened cal.com/lexdraft/demo
// (a 404) and always claimed the pop-up was blocked, because window.open with
// 'noopener' returns null even when the tab opens.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_CALENDAR_URL, openDemoCalendar } from '../demo-calendar';

const stubOpen = (ret: unknown) => {
  const open = vi.fn().mockReturnValue(ret);
  vi.stubGlobal('window', { open });
  return open;
};
afterEach(() => vi.unstubAllGlobals());

describe('demo booking calendar', () => {
  it('points at a real https booking page, not the old dead slug', () => {
    expect(DEMO_CALENDAR_URL).toMatch(/^https:\/\/[^/]+\.[a-z]{2,}\//);
    expect(DEMO_CALENDAR_URL).not.toContain('cal.com/lexdraft/demo');
  });

  it('reports opened when the tab opens, and cuts the opener link', () => {
    const tab = { opener: {} as unknown };
    const open = stubOpen(tab);
    expect(openDemoCalendar()).toBe(true);
    expect(open).toHaveBeenCalledWith(DEMO_CALENDAR_URL, '_blank');
    expect(tab.opener).toBeNull();
  });

  it('reports blocked only when the browser really blocks it', () => {
    stubOpen(null);
    expect(openDemoCalendar()).toBe(false);
  });
});
