// my-notes: pick some of my notes, to add them to a case (case page) or to
// put their text into a draft (Draft page).
import { useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { Modal } from '@/components/Modal';
import { useMyNotes, type ListedNote } from '@/hooks/useMyNotes';
import { noteHeading, type MyNotesFilter } from '@/lib/my-notes';
import './notes.css';

type PickerProps = {
  open: boolean;
  onClose: () => void;
  onPick: (notes: ListedNote[]) => void | Promise<void>;
  title: string;
  description: string;
  pickLabel: string;
  /** 'loose' on a case page: only notes that are not on a case yet. */
  filter?: MyNotesFilter;
  /** Leave out notes already on this case. */
  excludeCaseId?: string;
  busy?: boolean;
};

/** Mounted only while open: the list is read when the picker is opened, not
 *  on every page that has the button. */
export function MyNotesPicker(props: PickerProps) {
  return props.open ? <PickerBody {...props} /> : null;
}

function PickerBody({ open, onClose, onPick, title, description, pickLabel, filter = 'all', excludeCaseId, busy }: PickerProps) {
  const [q, setQ] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const { notes, loading, fromDevice, error } = useMyNotes(filter, q);
  // Notes still waiting on this device can't be moved yet (they have no id on the server).
  const list = notes.filter((n) => !n.waiting && (!excludeCaseId || n.caseId !== excludeCaseId));
  const toggle = (id: string) => setChosen((s) => { const t = new Set(s); if (t.has(id)) t.delete(id); else t.add(id); return t; });
  const close = () => { setChosen(new Set()); setQ(''); onClose(); };
  const picked = list.filter((n) => chosen.has(n.id));

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      description={description}
      width={640}
      footer={
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!picked.length || busy}
            onClick={() => void Promise.resolve(onPick(picked)).then(() => { setChosen(new Set()); setQ(''); })}>
            {busy ? 'Working…' : picked.length > 1 ? `${pickLabel} (${picked.length})` : pickLabel}
          </button>
        </>
      }
    >
      <div className="col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <Icon name="search" size={14} aria-hidden />
          <input className="input" style={{ flex: 1, fontSize: 16 }} placeholder="Search my notes" aria-label="Search my notes" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {fromDevice && <p className="body-sm muted" style={{ margin: 0 }}>No signal: these are the notes saved on this device.</p>}
        {loading && <p className="body-sm muted">Loading your notes…</p>}
        {error && <p className="body-sm" role="alert" style={{ margin: 0 }}>Your notes could not be loaded just now{list.length ? '; showing the copy on this device' : ''}. Check the connection and try again.</p>}
        {!loading && !error && list.length === 0 && (
          <p className="body-sm muted">{q.trim() ? `No note matches “${q.trim()}”.` : filter === 'loose' ? 'You have no notes waiting for a case. Write one on the Notes page.' : 'You have no notes yet. Write one on the Notes page.'}</p>
        )}
        <ul className="notes-list" style={{ maxHeight: 380, overflowY: 'auto' }}>
          {list.map((n) => (
            <li key={n.id}>
              <label className="notes-card" data-on={chosen.has(n.id) || undefined} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <input type="checkbox" checked={chosen.has(n.id)} onChange={() => toggle(n.id)} style={{ marginTop: 4, width: 18, height: 18 }} />
                <span className="col" style={{ gap: 4, minWidth: 0, flex: 1 }}>
                  <span className="notes-card-title">{noteHeading(n)}</span>
                  {n.body && <span className="notes-card-body">{n.body}</span>}
                  <span className="notes-chips">
                    <span className="notes-chip">{n.caseTitle ?? (n.caseId ? 'On a case' : 'Not on a case')}</span>
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}
