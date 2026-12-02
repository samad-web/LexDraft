import { useEffect, useRef, useState } from 'react';
import { Modal } from '@/components/Modal';
import { getStore } from '@/lib/court/store';
import { sendWaiting } from '@/lib/court/auto-prepare';
import { enqueueDraftEdit } from '@/lib/court/outbox';
import type { SavedCase } from '@/lib/court/prepare';

type Draft = SavedCase['drafts'][number];

// court-mode-draft-edit: read a saved draft, and make small edits with no
// signal. The edit is shown on the phone at once and sent later; if someone
// changed the draft meanwhile, both versions are kept and the advocate picks.
export function DraftModal({ draft, caseId, onClose, onSaved }: { draft: Draft | null; caseId: string; onClose: () => void; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => { setEditing(false); setError(null); }, [draft?.id]);

  const save = async () => {
    if (!draft || !body.current) return;
    const editedHtml = body.current.innerHTML;
    const bodyText = body.current.innerText;
    if (!bodyText.trim()) { setError('The draft can’t be empty.'); return; }
    const store = await getStore();
    if (!store) { setError('This phone can’t keep data for offline use.'); return; }
    await enqueueDraftEdit(store, {
      kind: 'draft-edit', caseId, draftId: draft.id, title: draft.title, base: draft.updatedAt,
      draft: { docType: draft.docType, language: draft.language, tone: draft.tone, fields: draft.fields, draftDate: draft.draftDate, matter: draft.matter },
      editedHtml, bodyText,
    });
    // Show the edit on the phone at once; the base version stays until it is sent.
    const rec = await store.get<SavedCase>(`case:${caseId}`);
    if (rec) {
      rec.value.drafts = rec.value.drafts.map((d) => (d.id === draft.id ? { ...d, editedHtml, bodyText } : d));
      await store.put({ key: rec.key, kind: 'case', caseId, value: rec.value });
    }
    void sendWaiting();
    setEditing(false);
    onSaved();
    onClose();
  };

  return (
    <Modal
      open={!!draft}
      onClose={onClose}
      title={draft?.title ?? 'Draft'}
      width={860}
      footer={
        editing
          ? <><button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => void save()}>Save edit</button></>
          : <><button type="button" className="btn" onClick={() => setEditing(true)}>Edit</button><button type="button" className="btn btn-primary" onClick={onClose}>Close</button></>
      }
    >
      {editing && <p className="body-sm muted" style={{ marginTop: 0 }}>Small edits only. Sent to DifAi when there is signal.</p>}
      {error && <p className="body-sm" role="alert">{error}</p>}
      {draft && (
        <div
          key={`${draft.id}-${editing}`}
          ref={body}
          className="draft-preview"
          contentEditable={editing}
          suppressContentEditableWarning
          aria-label={editing ? 'Edit the draft' : undefined}
          role={editing ? 'textbox' : undefined}
          aria-multiline={editing || undefined}
          style={editing ? { border: '1.5px solid var(--text-primary, #111)', padding: 12, borderRadius: 8, minHeight: 200 } : undefined}
          dangerouslySetInnerHTML={{ __html: draft.editedHtml?.trim() ? draft.editedHtml : `<p>${(draft.bodyText ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]!).replace(/\n/g, '</p><p>')}</p>` }}
        />
      )}
    </Modal>
  );
}
