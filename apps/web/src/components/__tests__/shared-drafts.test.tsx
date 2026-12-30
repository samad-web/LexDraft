/** Review item 11: a draft filed to a case is visible to teammates who can see
 *  the case. Theirs is read-only: listed with its author, "Make a copy"
 *  instead of Edit and Delete; /app/draft with it opens the read-only view. */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import type { DocumentRecord, SavedDraft } from '@lexdraft/types';

const h = vi.hoisted(() => ({
  docs: [] as DocumentRecord[],
  draft: null as SavedDraft | null,
}));
vi.mock('@/hooks/useDocuments', () => ({
  useDocuments: () => ({ data: h.docs, isLoading: false }),
  useDeleteDocument: () => ({ mutate: () => undefined, isPending: false }),
}));
vi.mock('@/hooks/useDrafts', () => ({
  useDeleteDraft: () => ({ mutate: () => undefined, isPending: false }),
  useMakeDraftCopy: () => ({ mutate: () => undefined, isPending: false }),
  useDraft: () => ({ data: h.draft, isLoading: false }),
  isReadOnlyDraft: (d: { canEdit?: boolean } | null) => d?.canEdit === false,
}));
vi.mock('@/hooks/usePresence', () => ({ useFirmWorking: () => ({}), workingLine: () => '' }));
vi.mock('@/hooks/useFirmAdmin', () => ({ useCan: () => true }));
vi.mock('../DocumentViewerModal', () => ({
  DocumentViewerModal: ({ doc }: { doc: DocumentRecord | null }) =>
    doc ? <div data-viewer={doc.id}>{doc.draftReadOnly ? 'read-only viewer' : 'viewer'} by {doc.createdByName}</div> : null,
}));
vi.mock('../NewDocumentModal', () => ({ NewDocumentModal: () => null }));
vi.mock('../MultiShareDialog', () => ({ MultiShareDialog: () => null }));

import { CaseDocumentsPanel } from '../CaseDocumentsPanel';
import { SharedDraftRoute } from '../SharedDraftRoute';

const CASE = 'Ravi v. State';
const row = (over: Partial<DocumentRecord>): DocumentRecord => ({
  id: 'd1', name: 'Notice', type: 'Legal Notice', updated: '2h ago', case: CASE, kind: 'draft', ...over,
});
const saved = (over: Partial<SavedDraft>): SavedDraft => ({
  id: 'd9', title: 'Bail application', docType: 'Bail', language: 'EN', tone: 'Professional', fields: {},
  editedHtml: '', bodyText: 'x', draftDate: null, matter: CASE, createdAt: '', updatedAt: '', ...over,
});

function panel(): string {
  return renderToStaticMarkup(<MemoryRouter><CaseDocumentsPanel matterTitle={CASE} /></MemoryRouter>);
}

describe('case file: a teammate\'s draft', () => {
  it('shows the author, "Read only" and "Make a copy"; no Edit and no Delete', () => {
    h.docs = [row({ id: 'shared', name: 'Shared notice', createdByName: 'Priya', draftReadOnly: true })];
    const html = panel();
    expect(html).toContain('Shared notice');
    expect(html).toContain('by Priya');
    expect(html).toContain('2 h ago'); // the server's short label in the app's words
    expect(html).toContain('Read only');
    expect(html).toContain('Make a copy: Shared notice');
    expect(html).not.toContain('Delete Shared notice');
    expect(html).not.toContain('Edit: Shared notice');
  });

  it('the caller\'s own draft keeps Delete and has no "Make a copy"', () => {
    h.docs = [row({ id: 'own', name: 'Own notice', createdByName: 'Me' })];
    const html = panel();
    expect(html).toContain('Delete Own notice');
    expect(html).not.toContain('Make a copy');
    expect(html).not.toContain('Read only');
  });

  it("an imported draft's edited file that is read-only offers a copy, not Edit", () => {
    h.docs = [row({ id: 'file', name: 'Edited petition', kind: 'document', hasFile: true, draftId: 'd2', draftReadOnly: true })];
    const html = panel();
    expect(html).toContain('Make a copy: Edited petition');
    expect(html).not.toContain('Edit: Edited petition');
  });
});

describe('/app/draft with a draft id', () => {
  const route = () => renderToStaticMarkup(
    <MemoryRouter initialEntries={[{ pathname: '/app/draft', state: { draftId: 'd9' } }]}>
      <SharedDraftRoute><div>the editor</div></SharedDraftRoute>
    </MemoryRouter>,
  );

  it("a teammate's read-only draft opens the read-only view, not the editor", () => {
    h.draft = saved({ canEdit: false, mine: false, authorName: 'Priya' });
    const html = route();
    expect(html).toContain('read-only viewer by Priya');
    expect(html).not.toContain('the editor');
  });

  it('a draft the caller may edit opens the editor', () => {
    h.draft = saved({ canEdit: true, mine: false });
    expect(route()).toContain('the editor');
    h.draft = saved({ canEdit: true, mine: true });
    expect(route()).toContain('the editor');
  });
});
