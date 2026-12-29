/** Admin UX review item 7: the AI usage page shows ₹ everywhere with $ only as
 *  a small second figure, converts with ONE rate (the API's usdInr), uses
 *  plain feature names, and "This month" matches the AI spend card. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AdminAiSpend, AdminAiUsageResponse, AdminAiUsageUser } from '@lexdraft/types';

const state = vi.hoisted(() => ({ usage: null as unknown, spend: null as unknown, users: [] as unknown[] }));

vi.mock('@tanstack/react-query', async (orig) => {
  const actual = await orig<typeof import('@tanstack/react-query')>();
  return {
    ...actual,
    useQuery: ({ queryKey }: { queryKey: readonly unknown[] }) => {
      const k = String(queryKey[1]);
      const data = k === 'ai-usage' ? state.usage : k === 'ai-spend' ? state.spend : k === 'ai-usage-users' ? { items: state.users } : undefined;
      return { data, isLoading: false, isError: false };
    },
    useMutation: () => ({ mutate: () => undefined, isPending: false, isError: false, error: null }),
    useQueryClient: () => ({ setQueryData: () => undefined, invalidateQueries: () => undefined }),
  };
});
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));

import { AiUsageView, rateOf } from '../AiUsageView';
import { AiSpendCard, spendRate } from '../AiSpendCard';
import { aiFeatureLabel, fmtAiInr } from '../../ai-money';

const RATE = 84;
const usage = (over: Partial<AdminAiUsageResponse> = {}): AdminAiUsageResponse => ({
  rangeStart: '2026-12-01T00:00:00.000Z',
  rangeEnd: '2026-12-29T15:00:00.000Z',
  totals: { tokensIn: 9_000_000, tokensOut: 1_000_000, totalTokens: 10_000_000, estCostUsd: 42.26, estCostInr: 3550 },
  usdInr: RATE,
  byFeature: [
    { feature: 'drafting', tokensIn: 1, tokensOut: 1, totalTokens: 5_000_000, estCostUsd: 20, estCostInr: 1680 },
    { feature: 'matter_chat', tokensIn: 1, tokensOut: 1, totalTokens: 2_000_000, estCostUsd: 10, estCostInr: 840 },
    { feature: 'translation' as never, tokensIn: 1, tokensOut: 1, totalTokens: 1_000_000, estCostUsd: 5, estCostInr: 420 },
    { feature: 'research' as never, tokensIn: 1, tokensOut: 1, totalTokens: 1_000_000, estCostUsd: 5, estCostInr: 420 },
  ],
  byFirm: [{ firmId: 'f1', firmName: 'Nair & Associates', tokensIn: 1, tokensOut: 1, totalTokens: 1, estCostUsd: 7.26, estCostInr: 610 }],
  trend: [{ day: '2026-12-28', tokensIn: 10, tokensOut: 5 }, { day: '2026-12-29', tokensIn: 20, tokensOut: 5 }],
  ...over,
});
const spend = (over: Partial<AdminAiSpend> = {}): AdminAiSpend => ({
  budgetUsd: 100, alertPcts: [80, 100], autopause: false, monthStart: '2026-12-01T00:00:00.000Z', paused: false,
  provider: null, providerError: 'Anthropic admin key not set', estimate: { usd: 42.26, inr: 3550 }, usdInr: RATE, usedPct: 42.3,
  ...over,
});
const user: AdminAiUsageUser = {
  userId: 'u1', name: 'Sunita Khan', email: 's@example.in', role: 'Solo Advocate', firmId: 'f1', firmName: 'Adv. Sunita Khan',
  calls: 56, tokensIn: 900_000, tokensOut: 88_200, estCostUsd: 4.62, estCostInr: 388, creditsUsed: 190, topFeature: 'translation' as never, creditCapMonth: null,
};

/** Every "$12.34" on the page must be a secondary figure: inside .ai-usd or after "≈ ". */
function looseDollars(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\$\d[\d,]*\.\d\d/g)) {
    const before = html.slice(Math.max(0, m.index! - 40), m.index!);
    if (!/class="ai-usd">$/.test(before) && !/≈ $/.test(before)) out.push(`${before}${m[0]}`);
  }
  return out;
}

describe('AI usage currency', () => {
  it('shows ₹ as the main figure everywhere, $ only as the small second one', () => {
    state.usage = usage(); state.spend = spend(); state.users = [user];
    const html = renderToStaticMarkup(<AiUsageView />);
    expect(html).toContain('₹3,550');
    expect(html).toContain('≈ $42.26');
    expect(html).toContain('₹1,680'); // per feature in ₹
    expect(html).toContain('₹610'); // per firm in ₹
    expect(html).toContain('₹388'); // per user in ₹
    expect(html).toContain('<span class="ai-usd">$7.26</span>');
    expect(looseDollars(html)).toEqual([]);
  });

  it('the month spend card and "This month" show the same total', () => {
    state.usage = usage(); state.spend = spend(); state.users = [];
    const page = renderToStaticMarkup(<AiUsageView />);
    const card = renderToStaticMarkup(<AiSpendCard />);
    expect(page).toContain('This month (1 Dec 2026 to today)');
    expect(card).toContain('₹3,550');
    expect(page.match(/₹3,550/g)!.length).toBeGreaterThanOrEqual(2); // summary + spend card
    expect(card).toContain('₹8,400'); // $100 budget at the one rate
    expect(card).not.toMatch(/>\$\d/);
  });

  it('uses one rate: the API\'s usdInr, or the rate its own totals imply', () => {
    expect(rateOf(usage())).toBe(RATE);
    expect(rateOf({ totals: { tokensIn: 0, tokensOut: 0, totalTokens: 0, estCostUsd: 10, estCostInr: 840 } })).toBe(84);
    expect(spendRate(spend())).toBe(RATE);
    expect(spendRate({ estimate: { usd: 10, inr: 840 } })).toBe(84);
    // A server without per-row ₹ still converts at that rate.
    state.usage = usage({ byFeature: [{ feature: 'review', tokensIn: 1, tokensOut: 1, totalTokens: 1, estCostUsd: 10 } as never] });
    state.users = [];
    expect(renderToStaticMarkup(<AiUsageView />)).toContain(fmtAiInr(840));
  });

  it('uses plain feature names', () => {
    state.usage = usage(); state.spend = spend(); state.users = [user];
    const html = renderToStaticMarkup(<AiUsageView />);
    for (const label of ['Drafting', 'Case chat', 'Translation', 'Research']) expect(html).toContain(`>${label}<`);
    expect(html).not.toMatch(/>(matter_chat|translation|research|drafting)</);
    expect(aiFeatureLabel('new_thing')).toBe('New thing');
    expect(aiFeatureLabel(null)).toBe('—');
  });

  it('puts the summary above the per-user table, and the chart has axes', () => {
    state.usage = usage(); state.spend = spend(); state.users = [user];
    const html = renderToStaticMarkup(<AiUsageView />);
    expect(html.indexOf('ai-summary-h')).toBeLessThan(html.indexOf('AI use per user'));
    expect(html).toContain('class="acc-axis"');
  });
});
