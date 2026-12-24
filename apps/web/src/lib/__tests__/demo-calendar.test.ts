// demo page (2026-12-24): "Book a guided demo" opened cal.com/lexdraft/demo, a
// 404. The demo page now embeds the owner's Google Calendar booking page.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEMO_CALENDAR_EMBED_URL, DEMO_CALENDAR_URL } from '../demo-calendar';

const signupView = readFileSync(resolve(__dirname, '../../views/SignupView.tsx'), 'utf8');

describe('demo booking calendar', () => {
  it('uses the Google booking page, not the old dead cal.com slug', () => {
    expect(DEMO_CALENDAR_URL).toMatch(/^https:\/\/calendar\.app\.google\/\w+$/);
    expect(DEMO_CALENDAR_EMBED_URL).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/appointments\/schedules\/[\w-]+\?gv=true$/);
    expect(signupView).not.toContain('cal.com');
  });

  it('the demo page is calendar booking only, embedded, with a new-tab fallback', () => {
    expect(signupView).toMatch(/<iframe\s+src=\{DEMO_CALENDAR_EMBED_URL\}/);
    expect(signupView).toContain('href={DEMO_CALENDAR_URL}');
    expect(signupView).not.toContain('Talk to our team');
  });
});
