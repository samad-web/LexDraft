/** coming-soon: eFiling, Clause Bank, Matter Intelligence, Title Reports and
 *  Mock Arguments. Owner 2026-12-03: open for everyone; only accounts the
 *  server marks `comingSoon` (Ananth's firm) still see SOON. */
import { describe, expect, it } from 'vitest';
import { visibleNavGroups } from '../nav-config';
import { waLink } from '../../HandOffCaseModal';

const ALL = ['matter.view', 'drafting.clauses', 'matter.intelligence', 'title_report.use', 'mock_arguments.use', 'drafting.ai'];
const FIVE = ['efiling', 'clauses', 'matter-intel', 'title-reports', 'mock-arguments'];
const badge = (id: string, comingSoon?: boolean) =>
  visibleNavGroups(ALL, 'Firm', { comingSoon }).flatMap((g) => g.items).find((i) => i.id === id)?.badge;

describe('Coming soon in the sidebar', () => {
  it('2026-12-03: most items without SOON (AI items keep AI); matter-intel always SOON', () => {
    for (const id of FIVE.filter((i) => i !== 'matter-intel')) expect(badge(id), id).not.toBe('SOON');
    expect(badge('matter-intel'), 'matter-intel').toBe('SOON');
    for (const id of ['title-reports', 'mock-arguments']) expect(badge(id), id).toBe('AI');
  });
  it('2026-12-03: an account marked comingSoon (Ananth) still sees SOON on all five', () => {
    for (const id of FIVE) expect(badge(id, true), id).toBe('SOON');
  });
  it('live features keep their badge either way', () => {
    expect(badge('draft')).toBe('AI');
    expect(badge('draft', true)).toBe('AI');
    expect(badge('formats')).toBeUndefined();
  });
});

describe('co-counsel: Send on WhatsApp', () => {
  it('AC2: opens WhatsApp to the bound number with the link typed in', () => {
    const u = waLink('+91 98765 43210', 'Ravi v. State', 'https://difai.in/co-counsel/accept/tok');
    expect(u).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(u!.split('text=')[1]!)).toContain('"Ravi v. State"');
    expect(decodeURIComponent(u!.split('text=')[1]!)).toContain('https://difai.in/co-counsel/accept/tok');
  });
  it('AC2: a bare 10-digit number gets +91; no number -> no button', () => {
    expect(waLink('9876543210', undefined, 'u')).toMatch(/wa\.me\/919876543210\?/);
    expect(waLink(null, undefined, 'u')).toBeNull();
  });
});
