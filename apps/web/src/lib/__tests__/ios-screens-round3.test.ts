import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { BillingStateResponse } from '@lexdraft/types';

// iPhone screenshot reviews of run 52596870764 (2026-12-30), round 3.
const env = vi.hoisted(() => ({ native: false }));
vi.mock('@/lib/google', async (orig) => ({ ...(await orig<typeof import('@/lib/google')>()), isNativeApp: () => env.native }));

import { currentPlanName, planHeaderText } from '../current-plan';
import { isPlaceholderCnr, shownCnr } from '../cnr';
import { creditMeterLabel } from '@/components/DraftMeter';
import { daysLeftNote, planDateIso, planDateLabel } from '@/views/BillingView';
import { discussionGateText, discussionGateTitle } from '@/components/team-chat/MatterDiscussionPanel';
import { revenuePeak } from '@/views/AnalyticsView';
import { formatRelativeTime } from '@/store/notifications';

const read = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const cur = (over: Partial<BillingStateResponse['current']> = {}): BillingStateResponse['current'] => ({
  planTier: 'Solo', planStatus: 'active', freePlan: false, trialEndsAt: null, renewsAt: null,
  billingCycle: null, selectedPlan: null, subscribed: false, seats: 1, munshiSeats: 0, ...over,
} as BillingStateResponse['current']);

describe('Plan & billing in the app', () => {
  it('one plan name for the billing page and the More header (not the raw "Solo" tier)', () => {
    expect(currentPlanName(cur())).toBe('Free');
    expect(currentPlanName(cur({ selectedPlan: 'advocate', subscribed: true }))).toBe('Advocate');
    expect(currentPlanName(null)).toBeNull();
    expect(read('components/shell/MorePage.tsx')).toMatch(/planHeaderText\(billing\.data\?\.current\)/);
    expect(read('components/shell/MorePage.tsx')).not.toMatch(/user\?\.plan && `\$\{user\.plan\} plan`/);
  });
  it('no "Paid until" / Billing rows in the app, no "- —" pair anywhere', () => {
    const active = cur({ renewsAt: '2027-02-01T00:00:00Z' });
    expect(planDateLabel(active, true)).toBe('Active until');
    expect(planDateLabel(active, false)).toBe('Paid until');
    expect(planDateIso(cur())).toBeNull();
    env.native = true;
    expect(daysLeftNote(cur())).toBe('');
    env.native = false;
    const b = read('views/BillingView.tsx');
    expect(b).toMatch(/\{\(!native \|\| planDateIso\(data\.current\)\) && \(/);
    expect(b).toMatch(/if \(!iso\) return '—';/);
  });
  it('credit line adds up on its face', () => {
    const d = { balance: 190, allowance: 150, usedThisCycle: 10, topup: 50, resetsAt: null };
    expect(creditMeterLabel(d)).toBe('190 credits left (140 left of 150 this month + 50 extra)');
    expect(creditMeterLabel({ ...d, balance: 140, topup: 0 })).toBe('140 credits left · 10 of 150 used this month');
    expect(creditMeterLabel(d, true)).toBe('190 credits left · 10 used this month');
  });
});

describe('TEMP- placeholder CNR is never shown', () => {
  it('helper', () => {
    expect(shownCnr('TEMP-20261226-1101')).toBe('');
    expect(isPlaceholderCnr('temp-1')).toBe(true);
    expect(shownCnr(' TNCH010012342026 ')).toBe('TNCH010012342026');
    expect(shownCnr(null)).toBe('');
  });
  it('display sites use it', () => {
    for (const f of ['views/ClientDetailView.tsx', 'views/ClientsView.tsx', 'components/MatterSelect.tsx', 'components/AssignCaseModal.tsx',
      'components/DraftCasePicker.tsx', 'components/RecentlyDeletedCasesModal.tsx', 'views/ArchiveView.tsx', 'components/shell/CmdK.tsx', 'views/DiaryView.tsx']) {
      expect(read(f), f).toMatch(/shownCnr\(/);
    }
    expect(read('views/ClientDetailView.tsx')).not.toMatch(/\{m\.cnr\}/);
  });
});

describe('Discussion tab', () => {
  it('plain words, a join button, and no tall empty card', () => {
    expect(discussionGateTitle(true)).toBe('Join the matter to see its discussion');
    expect(discussionGateText(false)).toBe('Ask the matter lead to add you to this matter team.');
    expect(discussionGateText(false, false)).toBe('No one leads this matter yet. A managing partner, practice group lead or firm admin can add people to its team.');
    const p = read('components/team-chat/MatterDiscussionPanel.tsx');
    expect(p).toMatch(/Join this discussion/);
    expect(p).toMatch(/\{d\.isMember && d\.conversation \? \(\s*\n\s*<section className="card" style=\{\{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', height: 'min\(70vh, 720px\)'/);
  });
});

describe('Wording, dates and pickers', () => {
  it('no desktop-only wording', () => {
    expect(read('views/ContractReviewView.tsx')).not.toMatch(/Drop a contract here|~120KB/);
    expect(read('components/matter-intel/MatterIntelPanel.tsx')).not.toMatch(/Drop PDFs/);
    expect(read('components/matter-intel/MatterIntelPanel.tsx')).toMatch(/className="ai-field-meta keyhint"/);
    expect(read('views/EcourtsView.tsx')).not.toMatch(/On clicking Search/);
    expect(read('components/case/CaseTabs.tsx')).toMatch(/\/> Add task/);
    expect(read('components/efiling/PortalLoginPanel.tsx')).toMatch(/>New user\? Register here ↗<\/a>/);
  });
  it('relative times read as words, not "3M AGO"', () => {
    const now = Date.parse('2026-12-30T10:00:00Z');
    expect(formatRelativeTime('2026-12-30T09:57:00Z', now)).toBe('3 min ago');
    expect(formatRelativeTime('2026-12-30T08:00:00Z', now)).toBe('2 h ago');
    expect(formatRelativeTime('2026-12-29T09:00:00Z', now)).toBe('yesterday');
    expect(formatRelativeTime('2026-12-27T09:00:00Z', now)).toBe('3 days ago');
    const panel = read('components/shell/NotificationPanel.tsx');
    expect(panel).not.toMatch(/toUpperCase\(\)/);
    expect(panel).toMatch(/Mark all read/);
  });
  it('Indian date style, not the phone locale ("Tue, Dec 29, 2026")', () => {
    expect(read('views/CauseListView.tsx')).toMatch(/toLocaleDateString\('en-IN', \{ weekday: 'short'/);
    for (const f of ['views/CalendarView.tsx', 'views/MockArgumentsView.tsx', 'views/SettingsView.tsx', 'components/DayHearingsModal.tsx']) {
      expect(read(f), f).not.toMatch(/toLocaleDateString\((undefined)?\)|toLocaleDateString\(undefined,/);
    }
  });
  it('no "peak ₹0L" on an empty chart', () => {
    expect(revenuePeak([{ value: 0 }, { value: 0 }])).toBeNull();
    expect(revenuePeak([{ value: 1, l: 'a' }, { value: 3, l: 'b' }])).toEqual({ value: 3, l: 'b' });
  });
  it('case pickers: title first, court hint in the normal font, capped at 45%', () => {
    const cb = readFileSync(resolve(__dirname, '../../../../../packages/ui/src/Combobox.tsx'), 'utf8');
    expect(cb).toMatch(/className="combobox-option-hint" style=\{\{ flex: '0 1 auto', maxWidth: '45%'/);
    expect(cb).not.toMatch(/<span className="mono" style=\{\{ fontSize: 11/);
  });
});

describe('Phone layout', () => {
  const css = read('styles/ios-screens.css');
  it('segments and chips on one line; cases sort on its own line; KPIs in a grid; pagination wraps', () => {
    expect(css).toMatch(/round 3 screens/);
    expect(css).toMatch(/\.ct-seg button \{ white-space: nowrap; flex: 1 1 auto; padding: 0 10px; \}/);
    expect(css).toMatch(/html\.ios-app \.chip \{ white-space: nowrap; \}/);
    expect(css).toMatch(/html\.ios-app \.cs-toolbar \.cs-chips \{ flex: 1 1 100%; \}/);
    expect(css).toMatch(/html\.ios-app\[data-ui='chambers'\] \.fm-kpis \{\s*display: grid;/);
    expect(css).toMatch(/html\.ios-app \.keyhint \{ display: none; \}/);
    expect(read('components/Pagination.tsx')).toMatch(/className="pagination-pages" style=\{\{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap'/);
  });
});


describe('More header plan state (review 2026-12-30)', () => {
  const base = { freePlan: false, selectedPlan: 'advocate', planTier: 'Solo', subscribed: true, planStatus: 'active' } as never;
  it('active plan: just the name', () => {
    expect(planHeaderText(base)).toBe('Advocate plan');
  });
  it('trial and not-active plans say so, without payment words', () => {
    expect(planHeaderText({ ...(base as object), planStatus: 'trial' } as never)).toBe('Advocate plan · Trial');
    expect(planHeaderText({ ...(base as object), planStatus: 'past_due' } as never)).toBe('Advocate plan · Not active');
    expect(planHeaderText({ ...(base as object), planStatus: 'cancelled' } as never)).toBe('Advocate plan · Not active');
  });
  it('unknown billing: nothing', () => {
    expect(planHeaderText(null)).toBeNull();
  });
});
