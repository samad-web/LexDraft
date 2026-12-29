/** legal-pack-email.md: the firm page shows the Terms & Privacy email for the
 *  owner (last status, version, why) and a "Send again" button. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AdminLegalPackSends } from '@lexdraft/types';

const state = vi.hoisted(() => ({ data: undefined as AdminLegalPackSends | undefined }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@tanstack/react-query', async (orig) => ({
  ...(await orig<object>()),
  useQuery: () => ({ data: state.data, isLoading: false, isError: false }),
  useMutation: () => ({ mutate: () => undefined, isPending: false }),
  useQueryClient: () => ({ invalidateQueries: () => undefined }),
}));

import { LegalPackEmailCard } from '../LegalPackEmailCard';

const base: AdminLegalPackSends = {
  currentVersion: '1.2',
  document: { ready: true, version: '1.2', effective: '16 November 2026', error: null },
  owner: { userId: 'u1', email: 'asha@example.test', name: 'Asha Rao' },
  items: [],
};
const render = () => renderToStaticMarkup(<LegalPackEmailCard firmId="f1" />);

describe('LegalPackEmailCard', () => {
  it('shows the owner and the last send', () => {
    state.data = { ...base, items: [{
      id: 's1', userId: 'u1', firmId: 'f1', firmName: 'Rao Chambers', email: 'asha@example.test', version: '1.2',
      reason: 'first_payment', status: 'sent', error: null, createdAt: '2026-12-29T10:00:00Z', sentAt: '2026-12-29T10:00:01Z',
    }] };
    const html = render();
    expect(html).toContain('Terms &amp; Privacy emails');
    expect(html).toContain('asha@example.test');
    expect(html).toContain('>sent<');
    expect(html).toContain('v1.2 · first payment');
    expect(html).toContain('Send again');
  });

  it('not sent yet, and the PDF not ready: says so', () => {
    state.data = { ...base, document: { ready: false, version: '1.1', effective: null, error: 'the PDF is version 1.1' } };
    const html = render();
    expect(html).toContain('Not sent yet.');
    expect(html).toContain('The PDF is not ready to send: the PDF is version 1.1');
  });

  it('no active user: the button is disabled', () => {
    state.data = { ...base, owner: null };
    const html = render();
    expect(html).toContain('no active user');
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Send again/);
  });
});
