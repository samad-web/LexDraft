/** Admin UX review 2026-12-29: the error log shows the error message (cut
 *  short, full text on hover) and the firm name in a column that fits. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { ErrorLogListItem } from '../../hooks/useErrorLog';

const row: ErrorLogListItem = {
  id: 'e1', occurredAt: '2026-12-29T14:58:00Z', requestId: 'req-12345678', userId: 'u1', userName: 'Harish Iyer',
  userEmail: 'harish@example.in', firmId: 'f1', firmName: 'Adv. Harish Iyer', method: 'POST', path: '/api/drafts/generate',
  status: 502, errorName: 'UpstreamError', errorMessage: 'The drafting engine did not answer within 60 seconds', userAgent: null,
  ip: null, resolvedAt: null, resolvedBy: null, resolutionNote: null,
};
vi.mock('../../hooks/useErrorLog', () => ({
  useErrorLogList: () => ({ data: { items: [row], total: 1 }, isLoading: false }),
  useErrorLogStats: () => ({ data: undefined }),
  useErrorLogDetail: () => ({ data: undefined, isLoading: true }),
  useResolveError: () => ({ mutate: () => undefined, isPending: false }),
  useUnresolveError: () => ({ mutate: () => undefined, isPending: false }),
}));

import { ErrorLogView } from '../ErrorLogView';

describe('ErrorLogView row', () => {
  it('shows the message with the full text in a tooltip, the firm and the user', () => {
    const html = renderToStaticMarkup(<MemoryRouter><ErrorLogView /></MemoryRouter>);
    expect(html).toContain('What went wrong');
    expect(html).toContain('title="UpstreamError: The drafting engine did not answer within 60 seconds"');
    expect(html).toContain('Adv. Harish Iyer');
    expect(html).toContain('Harish Iyer');
    expect(html).toContain('29 Dec 2026, 8:28 pm');
    expect(html).toContain('errlog-tbl');
  });
});

describe('ErrorLogView kind filter (admin polish 2026-12-29)', () => {
  it('defaults to server faults and offers user messages (4xx) and all', () => {
    const html = renderToStaticMarkup(<MemoryRouter><ErrorLogView /></MemoryRouter>);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Server faults/);
    expect(html).toContain('User messages (4xx)');
    expect(html).toContain('Server faults (7d)');
  });
});
