import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiClient: { defaults: {} } }));

import { DocumentDetailPanel } from '../MatterIntelPanel';

// Since 2026-12-29 a failed automatic summary stores no summary row (and is
// not charged). The case page must then offer "Summarise": no endless
// spinner, no error.

const DOC = {
  id: 'd1', caseId: 'c1', fileName: 'order.pdf', mimeType: 'application/pdf', sizeBytes: 100, pageCount: 2,
  status: 'ready', statusError: null, sourceType: 'upload', ingestedAt: '2026-12-29T10:00:00Z',
};

function render(doc: Record<string, unknown>): string {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  qc.setQueryData(['matter-intel', 'document', 'd1'], doc);
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc },
    createElement(DocumentDetailPanel, { caseId: 'c1', matterDocumentId: 'd1', onCitationClick: () => undefined })));
}

describe('DocumentDetailPanel: a ready document with no summary', () => {
  it('offers Summarise (enabled), with no spinner and no error', () => {
    const html = render(DOC);
    expect(html).toContain('>Summarise<');
    expect(html).toContain('No summary yet. Click &quot;Summarise&quot; to make one.');
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Summarise/);
    expect(html).not.toContain('lex-spinner');
    expect(html).not.toContain('role="alert"');
  });

  it('a document with a summary offers Re-summarise', () => {
    const html = render({ ...DOC, summary: {
      id: 's1', matterDocumentId: 'd1', documentType: 'order', parties: [], keyDates: [], operativeContent: 'Bail granted.',
      citations: [], executiveSummary: 'Bail granted on conditions.', modelUsed: 'anthropic:claude', generatedAt: '2026-12-29T10:01:00Z',
    } });
    expect(html).toContain('>Re-summarise<');
    expect(html).toContain('Bail granted on conditions.');
  });

  it('still being read: says the summary comes later, Summarise is not offered yet', () => {
    const html = render({ ...DOC, status: 'extracting' });
    expect(html).toContain('Summary will appear once extraction and indexing finish.');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Summarise/);
  });
});
