/** Code review item 25: an eCourts result can be added to an existing case,
 *  but only to one that has no CNR yet. */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/useCases', () => ({
  useCases: () => ({ data: [], isLoading: false }),
  useAttachEcourtsResult: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/store/ui', () => ({ useUIStore: () => () => undefined }));

const { attachableCases, hasNoCnr } = await import('../ecourts/AttachToCaseModal');

const c = (id: string, title: string, cnr: string, client = '', court = '') => ({ id, title, cnr, client, court });

describe('Add to an existing case', () => {
  it('offers only cases without a usable CNR (blank or TEMP- placeholder)', () => {
    expect(hasNoCnr({ cnr: '' })).toBe(true);
    expect(hasNoCnr({ cnr: 'TEMP-1735000000000' })).toBe(true);
    expect(hasNoCnr({ cnr: 'KLER010044852019' })).toBe(false);
    expect(hasNoCnr({ cnr: ' kler010044852019 ' })).toBe(false);

    const list = [
      c('1', 'Sharma v. State', 'TEMP-1'),
      c('2', 'Linked v. Already', 'KLER010044852019'),
      c('3', 'Anand v. Bose', ''),
    ];
    expect(attachableCases(list).map((x) => x.id)).toEqual(['3', '1']);
  });

  it('narrows by title, client or court', () => {
    const list = [
      c('1', 'Sharma v. State', 'TEMP-1', 'Ravi Sharma', 'City Civil Court'),
      c('3', 'Anand v. Bose', '', 'Meera Anand', 'High Court'),
    ];
    expect(attachableCases(list, 'meera').map((x) => x.id)).toEqual(['3']);
    expect(attachableCases(list, 'civil').map((x) => x.id)).toEqual(['1']);
    expect(attachableCases(list, 'sharma v').map((x) => x.id)).toEqual(['1']);
  });
});
