import type { ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { DocumentRecord, SavedDraft } from '@lexdraft/types';
import { isReadOnlyDraft, useDraft } from '@/hooks/useDrafts';
import { DocumentViewerModal } from './DocumentViewerModal';

/** The viewer's record for a draft (a "draft" row, as the Documents list makes). */
export function draftAsDocument(d: SavedDraft): DocumentRecord {
  return {
    id: d.id, name: d.title, type: d.docType, case: d.matter?.trim() || '-', updated: '', kind: 'draft',
    ...(d.authorName ? { createdByName: d.authorName } : {}),
    ...(isReadOnlyDraft(d) ? { draftReadOnly: true } : {}),
  };
}

/**
 * review item 11: /app/draft opened with a teammate's draft (from search, team
 * chat, a link) shows it read-only, with "Make a copy", instead of loading it
 * into the editor, where a save would be refused. Everything else (a new
 * draft, the caller's own draft, one they may edit) renders the editor.
 */
export function SharedDraftRoute({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const draftId = (location.state as { draftId?: string } | null)?.draftId ?? null;
  const draft = useDraft(draftId);
  if (draftId && draft.data && isReadOnlyDraft(draft.data)) {
    return (
      <DocumentViewerModal
        doc={draftAsDocument(draft.data)}
        onClose={() => (window.history.length > 1 ? navigate(-1) : navigate('/app/documents'))}
      />
    );
  }
  return <>{children}</>;
}
