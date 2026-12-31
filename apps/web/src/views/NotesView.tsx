// my-notes (owner 2026-12-29): one place for an advocate's notes. Write a note
// for a case, or on its own and add it to a case later; use any note for a
// draft. Works on an iPad (Apple Pencil), a phone (S Pen, finger) and a
// computer, and with no signal (saved copy + court outbox).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon, Select } from '@lexdraft/ui';
import type { CaseNoteVisibility } from '@lexdraft/types';
import { PageHeader } from '@/components/PageHeader';
import { DictateButton } from '@/components/DictateButton';
import { HandwritingPad } from '@/components/HandwritingPad';
import { useConfirm } from '@/components/ConfirmDialog';
import { CasePicker, type PickedCase } from '@/components/notes/CasePicker';
import { LeftBehindNotes } from '@/components/notes/LeftBehindNotes';
import { useCan } from '@/hooks/useFirmAdmin';
import {
  useCreateMyNote, useDeleteMyNote, useMyNotes, useNotesOffline, useSaveNotePages, useUpdateMyNote, useWaitingNote, type ListedNote,
} from '@/hooks/useMyNotes';
import { noteBrief, noteHeading, type MyNotesFilter } from '@/lib/my-notes';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import '@/components/notes/notes.css';

const TABS: Array<{ id: MyNotesFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'loose', label: 'Not on a case' },
  { id: 'on-case', label: 'On a case' },
];

function errText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? (err as Error)?.message ?? fallback;
}

/** "Saved on this device" toast: when it will go depends on why it waits. */
function waitText(signInAgain: boolean, lead: string): string {
  return `Saved on this device. ${lead} ${lead === 'It' ? 'will be sent' : 'saved as a note'} ${signInAgain ? 'after you sign in again' : 'when the signal is back'}.`;
}

/** The server said no: the note is kept once, in the list, as "Not sent". */
function refusedText(reason: string): string {
  return `Not sent: ${reason}. It is kept in your notes as “Not sent”, where you can send it again or remove it.`;
}

function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}

export function NotesView() {
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState<MyNotesFilter>('all');
  const [q, setQ] = useState('');
  const { notes, loading, fromDevice, savedAt, error, settling } = useMyNotes(filter, q);
  const isFirmAdmin = useCan('admin.users');
  const selectedId = params.get('note');
  const writing = params.get('new') === '1';
  const selected = useMemo(() => notes.find((n) => n.id === selectedId) ?? null, [notes, selectedId]);
  const open = writing || !!selected;
  const layoutRef = useRef<HTMLDivElement>(null);
  // On a phone or a tablet held upright the panel sits above the list: bring
  // it into view when a note or the editor opens.
  useEffect(() => {
    if (!open || window.matchMedia?.('(min-width: 960px)').matches) return;
    layoutRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }, [open, selectedId, writing]);
  // A note that has left the list (a waiting note was sent, or it was deleted
  // elsewhere): close its panel quietly.
  // (Only one that was shown: a link to a note not loaded yet stays open.)
  const seen = useRef<string | null>(null);
  if (selected) seen.current = selected.id;
  const gone = !writing && !!selectedId && !selected && !loading && !settling && seen.current === selectedId;
  useEffect(() => {
    if (gone) select(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  const select = (id: string | null) => setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); if (id) n.set('note', id); else n.delete('note'); return n; }, { replace: !!selectedId });
  const startNew = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('note'); n.set('new', '1'); return n; });
  const closeNew = () => setParams((p) => { const n = new URLSearchParams(p); n.delete('new'); n.delete('case'); n.delete('caseTitle'); return n; }, { replace: true });

  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHeader
        title="Notes"
        description="Write a note for a case, or on its own and add it to a case later. Use any note to start a draft."
        meta={fromDevice ? `No signal: notes saved on this device${savedAt ? ` (saved ${when(new Date(savedAt).toISOString())})` : ''}` : undefined}
        actions={<button type="button" className="btn btn-primary" onClick={startNew}><Icon name="plus" size={14} /> New note</button>}
      >
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="row" style={{ gap: 8, alignItems: 'center', flex: '1 1 260px', maxWidth: 520 }}>
            <Icon name="search" size={14} aria-hidden />
            <input className="input" style={{ flex: 1, fontSize: 16 }} placeholder="Search notes, cases, names" aria-label="Search notes" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="notes-tabs cs-seg" role="tablist" aria-label="Show">
            {TABS.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={filter === t.id} onClick={() => setFilter(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
      </PageHeader>

      <div className="notes-layout" data-open={open || undefined} ref={layoutRef} style={{ scrollMarginTop: 72 }}>
        <section aria-label="My notes" style={{ minWidth: 0 }}>
          {loading && <p className="body-sm muted">Loading your notes…</p>}
          {error && !notes.length && <p className="body-sm" role="alert">Your notes could not be loaded. Check the connection and try again.</p>}
          {!loading && !error && notes.length === 0 && (
            <div className="notes-panel" style={{ alignItems: 'flex-start' }}>
              <strong>{q.trim() ? `No note matches “${q.trim()}”.` : filter === 'loose' ? 'Every note is on a case.' : 'No notes yet.'}</strong>
              {!q.trim() && <p className="body-sm muted" style={{ margin: 0 }}>Type, speak or write by hand. A note can wait here until you know which case it is for.</p>}
              {!q.trim() && <button type="button" className="btn btn-primary" onClick={startNew}><Icon name="plus" size={14} /> New note</button>}
            </div>
          )}
          <ul className="notes-list">
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" className="notes-card" data-on={n.id === selectedId || undefined} onClick={() => select(n.id)} aria-current={n.id === selectedId || undefined}>
                  <span className="notes-card-title">{noteHeading(n)}</span>
                  {n.body && n.title && <span className="notes-card-body">{n.body}</span>}
                  <span className="notes-chips">
                    <span className="notes-chip"><Icon name={n.caseId ? 'cases' : 'edit'} size={11} />{n.caseId ? n.caseTitle ?? 'On a case' : 'Not on a case'}</span>
                    {n.waiting && <span className="notes-chip" data-tone={n.failed ? 'bad' : 'wait'}>{n.failed ? 'Not sent' : 'Waiting to send'}</span>}
                    {n.caseId && n.visibility === 'private' && <span className="notes-chip">Only me</span>}
                    <span className="body-sm muted">{when(n.updatedAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {writing && (
          <NoteEditor key={`new-${params.get('case') ?? ''}`} preset={params.get('case') ? { id: params.get('case')!, title: params.get('caseTitle') || 'This case' } : null} onDone={closeNew} />
        )}
        {!writing && selected && <NoteDetail key={selected.id} note={selected} onClose={() => select(null)} />}
        {!writing && selectedId && !selected && !gone && !loading && !settling && seen.current !== selectedId && (
          <div className="notes-panel"><p className="body-sm muted" style={{ margin: 0 }}>This note is not in your list.</p><button type="button" className="btn" onClick={() => select(null)}>Close</button></div>
        )}
      </div>

      <LeftBehindNotes enabled={isFirmAdmin} />
    </div>
  );
}

/** Case + visibility choice, shared by "new note" and "add to a case". */
function CaseChoice({ picked, onPick, visibility, onVisibility, autoOpen }: {
  picked: PickedCase | null; onPick: (c: PickedCase | null) => void;
  visibility: CaseNoteVisibility; onVisibility: (v: CaseNoteVisibility) => void; autoOpen?: boolean;
}) {
  const [choosing, setChoosing] = useState(!!autoOpen);
  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="body-sm muted">Case</span>
        <button type="button" className="btn btn-sm" onClick={() => setChoosing((v) => !v)} aria-expanded={choosing}>
          <Icon name="cases" size={12} /> {picked ? picked.title : 'Not on a case yet'} <Icon name="chevron" size={10} />
        </button>
      </div>
      {choosing && <CasePicker value={picked?.id ?? null} onChange={(c) => { onPick(c); setChoosing(false); }} autoFocus />}
      {picked && (
        <Select
          value={visibility}
          onChange={(v) => onVisibility(v as CaseNoteVisibility)}
          options={[
            { value: 'shared', label: 'Shared with the team and co-counsel on this case' },
            { value: 'private', label: 'Only me' },
          ]}
        />
      )}
    </div>
  );
}

function NoteEditor({ preset, onDone }: { preset: PickedCase | null; onDone: (saved: boolean) => void }) {
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const offline = useNotesOffline();
  const signInAgain = useAuthStore((s) => s.signInAgain);
  const create = useCreateMyNote();
  const savePages = useSaveNotePages();
  // "New note" for a case (/app/notes?new=1&case=<id>&caseTitle=…): the case is set.
  const [picked, setPicked] = useState<PickedCase | null>(preset);
  const [visibility, setVisibility] = useState<CaseNoteVisibility>('shared');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pad, setPad] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // Keyboard straight away on a computer; on a tablet or phone the advocate may
  // reach for the pen instead, so no keyboard pops up by itself.
  useEffect(() => { if (window.matchMedia?.('(pointer: fine)').matches) bodyRef.current?.focus(); }, []);

  const append = (t: string, sep: string) => setBody((prev) => (prev.trim() ? `${prev.trimEnd()}${sep}${t}` : t));
  const save = async () => {
    if (!body.trim() || create.isPending) return;
    try {
      const r = await create.mutateAsync({ title, body: body.trim(), caseId: picked?.id ?? null, ...(picked ? { caseTitle: picked.title, visibility } : {}) });
      if (r.status === 'refused') showToast({ type: 'amber', text: refusedText(r.reason) });
      else showToast({ type: 'sage', text: r.status === 'sent' ? (picked ? 'Note saved on the case' : 'Note saved') : waitText(signInAgain, 'It') });
      onDone(true);
    } catch (err) {
      showToast({ type: 'vermillion', text: errText(err, 'The note could not be saved') });
    }
  };
  const cancel = async () => {
    if ((body.trim() || title.trim()) && !(await confirm({ title: 'Discard this note?', message: 'What you wrote here will be lost.', confirmLabel: 'Discard', danger: true }))) return;
    onDone(false);
  };

  return (
    <section className="notes-panel" aria-label="New note">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 className="body-md" style={{ margin: 0, fontWeight: 600 }}>New note</h2>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void cancel()} aria-label="Close"><Icon name="close" size={12} /></button>
      </div>
      <CaseChoice picked={picked} onPick={setPicked} visibility={visibility} onVisibility={setVisibility} />
      <input className="input" style={{ fontSize: 16 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={200} aria-label="Title" />
      <div className="notes-actions">
        <DictateButton label="Speak" onTranscript={(t) => append(t, ' ')} />
        <button type="button" className="btn btn-sm" onClick={() => setPad(true)}
          title="Write with the Apple Pencil, the S Pen, a finger or a mouse, or add a photo of paper notes">
          <Icon name="edit" size={12} /> Write by hand
        </button>
      </div>
      <textarea
        ref={bodyRef}
        className="input notes-editor"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } }}
        placeholder="Facts, what the judge said, what to file, names and numbers… Type, speak or write by hand."
        maxLength={50_000}
        aria-label="Note"
      />
      {offline && <p className="body-sm muted" style={{ margin: 0 }}>No signal: the note is kept on this device and sent when the signal is back.</p>}
      <div className="notes-actions" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={() => void cancel()}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={!body.trim() || create.isPending}>
          {create.isPending ? 'Saving…' : 'Save note'}
        </button>
      </div>
      <HandwritingPad
        open={pad}
        onClose={() => setPad(false)}
        onText={(t) => append(t, '\n\n')}
        useLabel="Add to the note"
        hint={picked?.title}
        {...(offline ? {
          onSavePictures: async (pictures: Blob[]) => {
            const r = await savePages.mutateAsync({ pictures, title, caseId: picked?.id ?? null, ...(picked ? { caseTitle: picked.title, visibility } : {}) });
            if (r.status === 'refused') showToast({ type: 'amber', text: refusedText(r.reason) });
            else showToast({ type: 'sage', text: r.status === 'sent' ? 'Pages read and saved as a note' : waitText(signInAgain, 'They will be read and') });
            if (!body.trim()) onDone(true);
          },
          saveLabel: 'Read when back online',
          saveTitle: 'Kept on this device; read (½ credit a page) and saved as a note when there is signal',
        } : {})}
      />
    </section>
  );
}

function NoteDetail({ note, onClose }: { note: ListedNote; onClose: () => void }) {
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const offline = useNotesOffline();
  const update = useUpdateMyNote();
  const del = useDeleteMyNote();
  const waitingNote = useWaitingNote();
  const [mode, setMode] = useState<'view' | 'edit' | 'move'>('view');
  const [title, setTitle] = useState(note.title ?? '');
  const [body, setBody] = useState(note.body);
  const [picked, setPicked] = useState<PickedCase | null>(null);
  const [visibility, setVisibility] = useState<CaseNoteVisibility>(note.caseId ? note.visibility : 'shared');
  const mine = note.authorId === me?.id;
  const canChange = mine && !note.waiting && !offline;
  const needsNet = offline ? 'Needs internet' : undefined;

  const saveEdit = async () => {
    if (!body.trim()) return;
    try {
      await update.mutateAsync({ id: note.id, patch: { title: title.trim(), body: body.trim() }, fromCase: note.caseId });
      showToast({ type: 'sage', text: 'Note updated' });
      setMode('view');
    } catch (err) { showToast({ type: 'vermillion', text: errText(err, 'The note could not be updated') }); }
  };
  const move = async (to: PickedCase | null) => {
    try {
      await update.mutateAsync({ id: note.id, patch: { caseId: to?.id ?? null, ...(to ? { visibility } : {}) }, fromCase: note.caseId });
      showToast({ type: 'sage', text: to ? `Added to ${to.title}` : 'Taken off the case. Only you see it now.' });
      setMode('view');
    } catch (err) { showToast({ type: 'vermillion', text: errText(err, 'The note could not be moved') }); }
  };
  const takeOff = async () => {
    if (!(await confirm({ title: 'Take this note off the case?', message: 'It stays in your notes, and only you will see it.', confirmLabel: 'Take off' }))) return;
    await move(null);
  };
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this note?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await del.mutateAsync({ id: note.id, caseId: note.caseId });
      showToast({ type: 'sage', text: 'Note deleted' });
      onClose();
    } catch (err) { showToast({ type: 'vermillion', text: errText(err, 'The note could not be deleted') }); }
  };
  const useInDraft = () => navigate('/app/draft', {
    state: { brief: noteBrief([note]), ...(note.caseId ? { caseContext: { id: note.caseId, title: note.caseTitle ?? '' } } : {}) },
  });
  const copy = async () => {
    try { await navigator.clipboard.writeText(noteBrief([note])); showToast({ type: 'sage', text: 'Copied' }); }
    catch { showToast({ type: 'amber', text: 'Copying is not allowed here. Select the text and copy it.' }); }
  };

  return (
    <section className="notes-panel" aria-label="Note">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <div className="col" style={{ gap: 6, minWidth: 0 }}>
          <h2 className="body-md" style={{ margin: 0, fontWeight: 600, overflowWrap: 'anywhere' }}>{noteHeading(note)}</h2>
          <div className="notes-chips">
            {note.caseId
              ? <Link className="notes-chip" to={`/app/cases/${note.caseId}`}><Icon name="cases" size={11} />{note.caseTitle ?? 'Open the case'}</Link>
              : <span className="notes-chip">Not on a case · only you</span>}
            {note.caseId && <span className="notes-chip">{note.visibility === 'private' ? 'Only me' : 'Shared with the team'}</span>}
            {note.waiting && <span className="notes-chip" data-tone={note.failed ? 'bad' : 'wait'}>{note.failed ? 'Not sent' : 'Waiting to send'}</span>}
            <span className="body-sm muted">{when(note.updatedAt)}</span>
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Close"><Icon name="close" size={12} /></button>
      </div>

      {note.failed && <p className="body-sm" role="alert" style={{ margin: 0 }}>Could not be sent: {note.failed}</p>}

      {mode === 'edit' ? (
        <>
          <input className="input" style={{ fontSize: 16 }} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" maxLength={200} aria-label="Title" />
          <div className="notes-actions"><DictateButton label="Speak" onTranscript={(t) => setBody((p) => (p.trim() ? `${p.trimEnd()} ${t}` : t))} /></div>
          <textarea className="input notes-editor" value={body} onChange={(e) => setBody(e.target.value)} maxLength={50_000} aria-label="Note" autoFocus
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void saveEdit(); } }} />
          <div className="notes-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => { setTitle(note.title ?? ''); setBody(note.body); setMode('view'); }}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void saveEdit()} disabled={!body.trim() || update.isPending}>{update.isPending ? 'Saving…' : 'Save'}</button>
          </div>
        </>
      ) : (
        <>
          {note.body ? <p className="notes-body-text">{note.body}</p> : <p className="body-sm muted" style={{ margin: 0 }}>{note.file ? `File: ${note.file.name} (no text could be read from it)` : 'Empty note'}</p>}
          {note.file && note.body && <p className="body-sm muted" style={{ margin: 0 }}>From the file {note.file.name}</p>}
        </>
      )}

      {mode === 'move' && (
        <div className="col" style={{ gap: 8 }}>
          <strong className="body-sm">{note.caseId ? 'Move to another case' : 'Add to a case'}</strong>
          <CaseChoice picked={picked} onPick={setPicked} visibility={visibility} onVisibility={setVisibility} autoOpen />
          <div className="notes-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={() => { setPicked(null); setMode('view'); }}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!picked || picked.id === note.caseId || update.isPending} onClick={() => void move(picked)}>
              {update.isPending ? 'Saving…' : picked ? `Add to ${picked.title}` : 'Choose a case'}
            </button>
          </div>
        </div>
      )}

      {mode === 'view' && (
        <div className="notes-actions">
          {note.waiting ? (
            <>
              {note.failed && <button type="button" className="btn btn-sm" onClick={() => void waitingNote.retry(note.outboxId!)}>Send again</button>}
              {!note.failed && !offline && <span className="body-sm muted">Sending…</span>}
              <button type="button" className="btn btn-sm" onClick={() => void (async () => {
                // With signal it may be on its way right now: say so honestly.
                const message = note.failed || offline
                  ? 'It has not been sent, so it will be lost.'
                  : 'It is being sent. If it already reached the server it stays there; otherwise it will be lost.';
                if (await confirm({ title: 'Remove this note from the device?', message, confirmLabel: 'Remove', danger: true })) { await waitingNote.discard(note.outboxId!); onClose(); }
              })()}>Remove</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-sm btn-primary" onClick={useInDraft} disabled={!note.body.trim() || offline} title={offline ? 'Drafting needs internet' : undefined}><Icon name="draft" size={12} /> Use in a draft</button>
              {mine && <button type="button" className="btn btn-sm" onClick={() => setMode('move')} disabled={!canChange} title={needsNet}><Icon name="cases" size={12} /> {note.caseId ? 'Move to another case' : 'Add to a case'}</button>}
              {mine && <button type="button" className="btn btn-sm" onClick={() => setMode('edit')} disabled={!canChange || note.source === 'uploaded'} title={note.source === 'uploaded' ? 'Text from a file cannot be edited' : needsNet}><Icon name="edit" size={12} /> Edit</button>}
              <button type="button" className="btn btn-sm" onClick={() => void copy()} disabled={!note.body.trim()}>Copy text</button>
              {mine && note.caseId && <button type="button" className="btn btn-sm" onClick={() => void takeOff()} disabled={!canChange} title={needsNet}>Take off the case</button>}
              {mine && <button type="button" className="btn btn-sm" onClick={() => void remove()} disabled={!canChange || del.isPending} title={needsNet}><Icon name="trash" size={12} /> Delete</button>}
            </>
          )}
        </div>
      )}
      {offline && !note.waiting && mine && mode === 'view' && <p className="body-sm muted" style={{ margin: 0 }}>Editing, moving and deleting need internet. You can still read, copy and write new notes.</p>}
    </section>
  );
}
