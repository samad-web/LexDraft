// Owner 2026-12-30: when a member leaves the firm, the notes they wrote that
// were not on a case stay with the firm. Firm admins see them here and can
// add each one to a case, where it becomes a shared note for the team.
import { useState } from 'react';
import { Icon } from '@lexdraft/ui';
import type { CaseNote } from '@lexdraft/types';
import { CasePicker, type PickedCase } from '@/components/notes/CasePicker';
import { useAssignLeftBehind, useLeftBehindNotes, useNotesOffline } from '@/hooks/useMyNotes';
import { noteHeading } from '@/lib/my-notes';
import { useUIStore } from '@/store/ui';

function errText(err: unknown): string {
  const status = (err as { response?: { status?: number } })?.response?.status;
  if (status === 404) return 'the note or the case is no longer available. The list has been refreshed';
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? (err as Error)?.message ?? 'could not be added';
}

export function LeftBehindNotes({ enabled }: { enabled: boolean }) {
  const list = useLeftBehindNotes(enabled);
  const offline = useNotesOffline();
  const setMfaGate = useUIStore((s) => s.setMfaGate);
  const notes = list.data?.items ?? [];
  const locked = list.data?.locked;
  if (!enabled) return null;
  if (locked && !offline) {
    return (
      <section aria-label="Notes left by former members" className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <p className="body-sm muted" style={{ margin: 0 }}>Notes left by former members are shown to firm admins after two-step login.</p>
        <button type="button" className="btn btn-sm" onClick={() => setMfaGate(locked === 'mfa_setup_required' ? 'setup' : 'verify')}>
          {locked === 'mfa_setup_required' ? 'Set up two-step login' : 'Enter the code'}
        </button>
      </section>
    );
  }
  if (notes.length === 0) return null;
  return (
    <section aria-label="Notes left by former members" className="col" style={{ gap: 10 }}>
      <div className="col" style={{ gap: 4 }}>
        <h2 className="h4" style={{ margin: 0 }}>Notes left by former members</h2>
        <p className="body-sm muted" style={{ margin: 0 }}>
          Notes not on a case, written by people who have left the firm. Only firm admins see this. Adding a note to a case shares it with everyone on that case, including co-counsel. It cannot be taken off again.
        </p>
        {offline && <p className="body-sm muted" style={{ margin: 0 }}>No signal: notes can be added to a case when the signal is back.</p>}
      </div>
      <ul className="notes-list">
        {notes.map((n) => <LeftBehindItem key={n.id} note={n} offline={offline} />)}
      </ul>
    </section>
  );
}

function LeftBehindItem({ note, offline }: { note: CaseNote; offline: boolean }) {
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<PickedCase | null>(null);
  const assign = useAssignLeftBehind();
  const showToast = useUIStore((s) => s.showToast);
  const save = () => {
    if (!picked) return;
    assign.mutate({ id: note.id, caseId: picked.id }, {
      // The note leaves the list when it reloads; until then no second tap.
      onSuccess: () => showToast({ type: 'sage', text: `Added to ${picked.title}. Everyone on that case can see it now.` }),
      onError: (err) => { setPicked(null); showToast({ type: 'amber', text: `Not added: ${errText(err)}.` }); },
    });
  };
  return (
    <li>
      <div className="notes-card" style={{ cursor: 'default' }}>
        <button type="button" className="btn btn-ghost" style={{ justifyContent: 'flex-start', padding: 0, textAlign: 'left' }} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span className="notes-card-title">{noteHeading(note)}</span>
        </button>
        {open
          ? <p className="body-sm" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{note.body || (note.file ? `File: ${note.file.name}` : '')}</p>
          : note.body && note.title && <span className="notes-card-body">{note.body}</span>}
        <span className="notes-chips">
          <span className="notes-chip"><Icon name="members" size={11} />{note.authorName || 'Former member'}</span>
          <span className="body-sm muted">{new Date(note.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        </span>
        {!offline && !picked && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-sm" onClick={() => setChoosing((v) => !v)} aria-expanded={choosing}>
              <Icon name="cases" size={12} /> Add to a case <Icon name="chevron" size={10} />
            </button>
          </div>
        )}
        {!offline && choosing && !picked && <CasePicker value={null} allowNone={false} onChange={(c) => { setPicked(c); setChoosing(false); }} autoFocus />}
        {!offline && picked && (
          <div className="col" style={{ gap: 8 }} role="group" aria-label="Confirm">
            <p className="body-sm" style={{ margin: 0 }}>
              Add this note to <strong>{picked.title}</strong>? Everyone on that case, including co-counsel, will see it. It cannot be taken off again.
            </p>
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-sm btn-primary" onClick={save} disabled={assign.isPending || assign.isSuccess}>
                {assign.isPending ? 'Adding…' : assign.isSuccess ? 'Added' : `Add to ${picked.title}`}
              </button>
              {!assign.isSuccess && <button type="button" className="btn btn-sm" onClick={() => setPicked(null)} disabled={assign.isPending}>Cancel</button>}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}
