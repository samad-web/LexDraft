/** admin-accuracy.md: the firm page's "Internal / test account" switch. */
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { FirmDetail } from '@lexdraft/types';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));

import { InternalCard } from '../FirmDetailView';

const firm = (o: Partial<FirmDetail>): FirmDetail => ({
  id: 'f1', name: 'Acme', seats: 1, seatsUsed: 1, caseCount: 0, status: 'active', aiPaused: false, creditsLeft: 0,
  planName: 'Advocate', createdAt: '2026-01-01T00:00:00Z', landRecords: null,
  plan: { tier: 'Solo', status: 'active', mrrInr: 699, renewsAt: '2027-01-01', creditAllowance: null },
  branding: { displayName: 'Acme', logoUrl: null, accentColor: null }, flags: [], recentAudit: [], members: [],
  ...o,
} as FirmDetail);
const render = (f: FirmDetail) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><InternalCard firm={f} /></QueryClientProvider>,
);

describe('Internal / test account switch', () => {
  it('says what it does, off for a real firm', () => {
    const html = render(firm({ internal: false, internalMarked: false }));
    expect(html).toContain('Internal / test account: left out of all dashboard numbers');
    expect(html).toContain('role="switch"');
    expect(html).not.toContain('checked=""');
    expect(html).not.toContain('Already left out automatically');
  });
  it('on when marked by hand', () => {
    expect(render(firm({ internal: true, internalMarked: true, internalReason: 'marked' }))).toContain('checked=""');
  });
  it('explains a firm left out by the rule without a mark', () => {
    const html = render(firm({ internal: true, internalMarked: false, internalReason: 'superadmin' }));
    expect(html).toContain('Already left out automatically: has a difai superadmin member');
  });
});
