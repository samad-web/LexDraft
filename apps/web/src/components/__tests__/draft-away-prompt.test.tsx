import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiClient: { defaults: {} } }));

import { DraftAwayPrompt } from '../DraftAwayPrompt';
import { newRunId, type AwayDraft } from '@/hooks/useDrafting';

// Background drafts (2026-12-29): a draft whose connection dropped finishes on
// the server and is saved; the drafting page offers it once.

function render(items: AwayDraft[], openDraftId: string | null = null): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['drafting', 'away'], { items });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc },
    createElement(DraftAwayPrompt, { openDraftId, onOpen: () => true })));
}

const ITEM: AwayDraft = { notificationId: 'n1', draftId: 'd1', docType: 'Legal notice', finishedAt: '2026-12-29T10:00:00Z' };

describe('DraftAwayPrompt', () => {
  it('names the document and offers to open it', () => {
    const html = render([ITEM]);
    expect(html).toContain('Your Legal notice draft finished while you were away.');
    expect(html).toContain('>Open it<');
    expect(html).toContain('aria-label="Dismiss"');
  });

  it('shows nothing when no draft finished in the background', () => {
    expect(render([])).toBe('');
  });

  it('does not offer the draft already on screen', () => {
    expect(render([ITEM], 'd1')).toBe('');
    expect(render([ITEM, { ...ITEM, notificationId: 'n2', draftId: 'd2', docType: 'Bail application' }], 'd1'))
      .toContain('Your Bail application draft finished while you were away.');
  });
});

describe('newRunId', () => {
  it('is a v4 uuid (the server checks z.string().uuid())', () => {
    const id = newRunId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newRunId()).not.toBe(id);
  });
});
