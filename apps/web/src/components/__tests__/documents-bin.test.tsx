/** Code review item 19b: the Documents Bin lists deleted documents with Restore
 *  and Delete forever (for those who can edit documents), and days left. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DocumentRecord } from '@lexdraft/types';

const h = vi.hoisted(() => ({
  items: [] as DocumentRecord[],
  features: new Set<string>(['drafting.basic']),
}));
vi.mock('@/hooks/useDocuments', () => ({
  useBinnedDocuments: () => ({ isLoading: false, isError: false, data: { items: h.items, days: 30 } }),
  useRestoreDocument: () => ({ mutate: () => undefined, isPending: false }),
  usePurgeDocument: () => ({ mutate: () => undefined, isPending: false }),
}));
vi.mock('@/hooks/useFirmAdmin', () => ({ useCan: (k: string) => h.features.has(k) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => true }));
vi.mock('@/components/MatterLink', () => ({ MatterLink: ({ label }: { label: string }) => <span>{label}</span> }));

import { DocumentsBin, binDaysLeft } from '../DocumentsBin';

const binned = (over: Partial<DocumentRecord> = {}): DocumentRecord => ({
  id: 'd1', name: 'Vakalat - Sharma', type: 'Vakalat', updated: '', case: 'Sharma v. State', caseId: 'c1',
  deletedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(), ...over,
});

describe('Documents Bin', () => {
  it('lists each binned document with its case, days left, Restore and Delete forever', () => {
    h.items = [binned()];
    h.features = new Set(['drafting.basic']);
    const html = renderToStaticMarkup(<DocumentsBin />);
    expect(html).toContain('Vakalat - Sharma');
    expect(html).toContain('Sharma v. State');
    expect(html).toContain('28 days left');
    expect(html).toContain('>Restore</button>');
    expect(html).toContain('>Delete forever</button>');
    expect(html).toContain('stay here for 30 days');
  });

  it('hides Restore and Delete forever from someone who cannot edit documents', () => {
    h.items = [binned()];
    h.features = new Set();
    const html = renderToStaticMarkup(<DocumentsBin />);
    expect(html).toContain('Vakalat - Sharma');
    expect(html).not.toContain('Delete forever</button>');
  });

  it('says when the Bin is empty', () => {
    h.items = [];
    expect(renderToStaticMarkup(<DocumentsBin />)).toContain('The Bin is empty');
  });

  it('counts the days left before the 30-day sweep', () => {
    const now = new Date('2026-12-29T10:00:00Z');
    expect(binDaysLeft('2026-12-29T09:00:00Z', 30, now)).toBe(30);
    expect(binDaysLeft('2026-12-01T10:00:00Z', 30, now)).toBe(2);
    expect(binDaysLeft('2026-11-01T10:00:00Z', 30, now)).toBe(0);
    expect(binDaysLeft(undefined, 30, now)).toBe(30);
  });
});
