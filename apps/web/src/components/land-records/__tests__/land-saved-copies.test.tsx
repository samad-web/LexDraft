/** land-saved-copies.md AC2 (screen): saved copies list and the dated saved-copy view. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LandSavedCopy } from '@/hooks/useLandRecords';

const h = vi.hoisted(() => ({ items: [] as LandSavedCopy[] }));
vi.mock('@/hooks/useLandRecords', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useLandRecords')>()),
  useLandSavedCopies: () => ({ isLoading: false, isError: false, data: h.items }),
  useRemoveSavedLandCopy: () => ({ mutate: () => undefined, isPending: false }),
  useFileSavedLandCopy: () => ({ mutate: () => undefined, isPending: false }),
  useSaveLandResult: () => ({ mutate: () => undefined, isPending: false }),
}));
vi.mock('@/hooks/useCases', () => ({ useCases: () => ({ data: [] }) }));
vi.mock('@/hooks/useTitleReports', () => ({ useTitleReports: () => ({ data: { items: [] } }) }));

import { LandSavedPanel } from '../LandSavedPanel';
import { LandResultPanel } from '../LandResultPanel';

const copy: LandSavedCopy = {
  id: '6f1c2d3e-0000-4000-8000-000000000001', service: 'patta',
  label: 'View Patta / Chitta / FMB - S.No. 12/3A - Ayanavaram, Purasawalkam, Chennai',
  summary: { Village: 'Ayanavaram' }, fetchedAt: '2026-11-12T05:30:00.000Z',
};

describe('Saved copies', () => {
  it('AC2 lists each saved copy with its service, fetch date and Open', () => {
    h.items = [copy];
    const html = renderToStaticMarkup(<LandSavedPanel onSearchLive={() => undefined} />);
    expect(html).toContain('S.No. 12/3A - Ayanavaram');
    expect(html).toContain('12 Nov 2026');
    expect(html).toContain('>Open</button>');
    expect(html).toContain('open even when eservices.tn.gov.in is down');
  });

  it('AC2 empty state says records will appear once fetched', () => {
    h.items = [];
    expect(renderToStaticMarkup(<LandSavedPanel onSearchLive={() => undefined} />)).toContain('No saved copies yet');
  });

  it('AC2 a saved copy is stamped with its fetch date and never called live', () => {
    const html = renderToStaticMarkup(
      <LandResultPanel
        source={{ savedId: copy.id, fetchedAt: copy.fetchedAt }}
        service="patta"
        result={{ title: copy.label, fields: [], sections: [], text: '', hasPdf: true, source: 'document' }}
        onSearchAgain={() => undefined}
        searchAgainLabel="Fetch the latest from Land Records"
      />,
    );
    expect(html).toContain('Saved copy · fetched 12 Nov 2026');
    expect(html).toContain('may have changed since');
    expect(html).not.toContain('fetched live');
    expect(html).toContain('Fetch the latest from Land Records');
  });

  it('a live result still reads "fetched live"', () => {
    const html = renderToStaticMarkup(
      <LandResultPanel
        source={{ sessionId: 's1' }}
        service="patta"
        result={{ title: 'Patta', fields: [{ label: 'Patta Number', value: '101' }], sections: [], text: '', hasPdf: false }}
        onSearchAgain={() => undefined}
      />,
    );
    expect(html).toContain('fetched live');
    expect(html).not.toContain('Saved copy');
  });
});
