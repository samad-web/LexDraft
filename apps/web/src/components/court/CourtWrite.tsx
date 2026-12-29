import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/Modal';
import { useNet } from '@/lib/connectivity';
import { getStore, localDay } from '@/lib/court/store';
import { sendWaiting } from '@/lib/court/auto-prepare';
import { discard, enqueue, listOutbox, resolveClash, retry, type OutboxItem, type OutboxOp } from '@/lib/court/outbox';
import { addAiRequest } from '@/lib/court/ai-requests';
import { HandwritingPad } from '@/components/HandwritingPad';
import { pictureName } from '@/lib/handwriting';

// court-mode-outbox: write in court with no signal. Everything is kept on the
// phone and sent by itself when the signal is back.

const MAX_FILE_BYTES = 20 * 1024 * 1024;
type Form = 'next-date' | 'note' | 'reminder' | 'ai' | null;

const describe = (op: OutboxOp): string => {
  switch (op.kind) {
    case 'note': return `Note: ${op.body.slice(0, 60)}`;
    case 'next-date': return `Next date ${op.date} ${op.time} · ${op.purpose}`;
    case 'reminder': return `Reminder: ${op.title} (${op.remindAt.slice(0, 16).replace('T', ' ')})`;
    case 'task-done': return `Task done: ${op.title}`;
    case 'file': return `${op.mime.startsWith('audio/') ? 'Voice note' : 'Photo'}: ${op.name}`;
    case 'draft-edit': return `Draft edit: ${op.title}`;
    case 'my-note': return `My note: ${(op.title || op.body).slice(0, 60)}`;
    case 'my-note-pages': return `Handwritten note: ${op.pages.length} page${op.pages.length === 1 ? '' : 's'}`;
  }
};

async function storeOrThrow() {
  const st = await getStore();
  if (!st) throw new Error('This phone can’t keep data for offline use (private browsing?).');
  return st;
}

export function useCaseOutbox(caseId: string) {
  return useQuery({
    queryKey: ['court', 'outbox', caseId],
    networkMode: 'always',
    queryFn: async () => { const st = await getStore(); return st ? listOutbox(st, caseId) : []; },
  });
}

/** Add a write to the outbox, then send at once if there is signal. */
export async function write(op: OutboxOp): Promise<void> {
  await enqueue(await storeOrThrow(), op);
  void sendWaiting();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function CourtWrite({ caseId, caseTitle, court, hearings = [] }: {
  caseId: string;
  caseTitle: string;
  court: string;
  /** The saved case's hearings: today's is the one a next date adjourns. */
  hearings?: Array<{ id: string; date: string }>;
}) {
  const qc = useQueryClient();
  const offline = useNet((s) => s.status === 'offline');
  const items = useCaseOutbox(caseId);
  const [form, setForm] = useState<Form>(null);
  const [compare, setCompare] = useState<OutboxItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pad, setPad] = useState(false);
  const [f, setF] = useState({ date: '', time: '10:30', purpose: 'Hearing', text: '', title: '', at: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const refresh = () => qc.invalidateQueries({ queryKey: ['court'] });

  const save = async (op: OutboxOp) => {
    setError(null);
    try {
      await write(op);
      setForm(null);
      setF({ date: '', time: '10:30', purpose: 'Hearing', text: '', title: '', at: '' });
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form === 'next-date') {
      const today = localDay();
      if (!f.date || f.date < today) { setError('Pick the next date (today or later).'); return; }
      // Today's hearing is marked adjourned to this date when it is sent.
      const heard = hearings.find((h) => h.date === today && UUID.test(h.id));
      void save({
        kind: 'next-date', caseId, caseTitle, date: f.date, time: f.time || '10:30', court: court || 'Court',
        purpose: f.purpose.trim() || 'Hearing', heardOn: today, ...(heard ? { hearingId: heard.id } : {}),
        ...(f.text.trim() ? { note: f.text.trim() } : {}),
      });
    } else if (form === 'note') {
      if (!f.text.trim()) { setError('Write the note first.'); return; }
      void save({ kind: 'note', caseId, body: f.text.trim() });
    } else if (form === 'ai') {
      if (!f.text.trim()) { setError('Write what you want drafted.'); return; }
      void (async () => {
        try {
          await addAiRequest(await storeOrThrow(), caseId, f.text);
          setForm(null);
          setF({ date: '', time: '10:30', purpose: 'Hearing', text: '', title: '', at: '' });
          await refresh();
        } catch (err) { setError((err as Error).message); }
      })();
    } else if (form === 'reminder') {
      if (!f.title.trim() || !f.at) { setError('Add what to remind and when.'); return; }
      void save({ kind: 'reminder', caseId, title: f.title.trim().slice(0, 160), remindAt: new Date(f.at).toISOString(), ...(f.text.trim() ? { note: f.text.trim().slice(0, 500) } : {}) });
    }
  };

  const addFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) { setError('That file is over 20 MB. Take a smaller photo or a shorter recording.'); return; }
    setError(null);
    try {
      const st = await storeOrThrow();
      const blobId = `pending-file:${caseId}:${Date.now()}`;
      // No case tag: a photo waiting to be sent is never touched by the nightly cleanup.
      await st.putBlob({ id: blobId, caseIds: [], mime: file.type || 'application/octet-stream' }, new Uint8Array(await file.arrayBuffer()));
      await save({ kind: 'file', caseId, caseTitle, name: file.name || `photo-${Date.now()}.jpg`, mime: file.type || 'image/jpeg', size: file.size, blobId });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  // handwritten-notes: pages written in court are kept as pictures (offline OK)
  // and filed in the case documents when the signal is back.
  const savePictures = async (pictures: Blob[]) => {
    const st = await storeOrThrow();
    const now = new Date();
    // All pictures are put on the phone first; if one can't be (phone full),
    // none is queued, so trying again never files a page twice (review 2026-12-29).
    const ids = pictures.map((_, i) => `pending-file:${caseId}:${now.getTime()}-${i}`);
    const put: string[] = [];
    try {
      for (const [i, b] of pictures.entries()) {
        await st.putBlob({ id: ids[i]!, caseIds: [], mime: b.type || 'image/png' }, new Uint8Array(await b.arrayBuffer()));
        put.push(ids[i]!);
      }
    } catch (err) {
      await st.removeBlobs(put).catch(() => undefined);
      throw err;
    }
    let queued = 0;
    try {
      for (const [i, b] of pictures.entries()) {
        const mime = b.type || 'image/png';
        await write({ kind: 'file', caseId, caseTitle, name: pictureName(now, i, pictures.length, mime), mime, size: b.size, blobId: ids[i]! });
        queued += 1;
      }
    } finally {
      if (queued < ids.length) await st.removeBlobs(ids.slice(queued)).catch(() => undefined); // never left behind unqueued
      await refresh();
    }
  };
  const saveReadNote = async (text: string) => {
    setError(null);
    try { await write({ kind: 'note', caseId, body: text }); await refresh(); } catch (err) { setError((err as Error).message); }
  };

  const act = async (fn: (st: Awaited<ReturnType<typeof storeOrThrow>>) => Promise<void>) => {
    await fn(await storeOrThrow());
    void sendWaiting();
    await refresh();
  };

  return (
    <section className="card" style={{ padding: 16, marginTop: 12 }}>
      <h2 className="eyebrow">Write in court</h2>
      <p className="body-sm muted" style={{ margin: '4px 0 10px' }}>
        {offline ? 'No signal: what you add is kept on the phone and sent by itself later.' : 'Sent now.'}
      </p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-sm" onClick={() => { setError(null); setForm('next-date'); }}>Next date</button>
        <button type="button" className="btn btn-sm" onClick={() => { setError(null); setForm('note'); }}>Note</button>
        <button type="button" className="btn btn-sm" onClick={() => { setError(null); setPad(true); }}
          title="Write with the Apple Pencil, a stylus or your finger. Works without signal.">Write by hand</button>
        <button type="button" className="btn btn-sm" onClick={() => { setError(null); setForm('reminder'); }}>Reminder</button>
        <button type="button" className="btn btn-sm" onClick={() => { setError(null); setForm('ai'); }}>Ask AI later</button>
        <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
          Photo or voice note
          <input type="file" accept="image/*,audio/*" className="sr-only" onChange={(e) => { void addFile(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      {error && !form && <p className="body-sm" role="alert" style={{ marginTop: 8 }}>{error}</p>}
      <HandwritingPad
        open={pad}
        onClose={() => setPad(false)}
        title="Write by hand"
        hint={caseTitle}
        onSavePictures={savePictures}
        onText={(t) => void saveReadNote(t)}
        useLabel="Save as case note"
      />

      {(items.data?.length ?? 0) > 0 && (
        <ul className="col" style={{ gap: 6, margin: '12px 0 0', padding: 0, listStyle: 'none' }}>
          {items.data!.map((it: OutboxItem) => (
            <li key={it.id} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span className="body-sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                {describe(it.op)} · <strong>{it.state === 'failed' ? `Not sent: ${it.error}` : it.state === 'clash' ? 'Changed by someone else meanwhile' : 'Waiting to send'}</strong>
              </span>
              {it.state === 'clash' && (
                <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm" onClick={() => setCompare(it)}>Compare</button>
                  <button type="button" className="btn btn-sm" onClick={() => void act((st) => resolveClash(st, it, 'mine'))}>Keep mine</button>
                  <button type="button" className="btn btn-sm" onClick={() => void act((st) => resolveClash(st, it, 'theirs'))}>Keep theirs</button>
                </span>
              )}
              {it.state === 'failed' && (
                <span className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void act((st) => retry(st, it))}>Try again</button>
                  <button type="button" className="btn btn-sm" onClick={() => void act((st) => discard(st, it))}>Delete</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal open={!!compare} onClose={() => setCompare(null)} title="Your edit and the newer version" width={960}>
        {compare?.op.kind === 'draft-edit' && (
          <div className="col" style={{ gap: 16 }}>
            <section>
              <h3 className="eyebrow">Yours (written offline)</h3>
              <div className="draft-preview card" style={{ padding: 12 }} dangerouslySetInnerHTML={{ __html: compare.op.editedHtml }} />
            </section>
            <section>
              <h3 className="eyebrow">Newer version on DifAi{compare.theirs ? ` (${new Date(compare.theirs.updatedAt).toLocaleString('en-IN')})` : ''}</h3>
              <div className="draft-preview card" style={{ padding: 12 }} dangerouslySetInnerHTML={{ __html: compare.theirs?.editedHtml ?? '' }} />
            </section>
          </div>
        )}
      </Modal>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form === 'next-date' ? 'Next date' : form === 'note' ? 'Note' : form === 'ai' ? 'Ask AI later' : 'Reminder'}
        width={480}
        onSubmit={submit}
        footer={<><button type="button" className="btn" onClick={() => setForm(null)}>Cancel</button><button type="submit" className="btn btn-primary">Save</button></>}
      >
        <div className="col" style={{ gap: 10 }}>
          {form === 'next-date' && (
            <>
              <label className="col" style={{ gap: 4 }}><span className="body-sm">Next date</span><input className="input" type="date" required value={f.date} min={localDay()} onChange={set('date')} /></label>
              <label className="col" style={{ gap: 4 }}><span className="body-sm">Time</span><input className="input" type="time" value={f.time} onChange={set('time')} /></label>
              <label className="col" style={{ gap: 4 }}><span className="body-sm">Purpose</span><input className="input" value={f.purpose} onChange={set('purpose')} placeholder="Evidence, Arguments…" /></label>
              <p className="body-sm muted" style={{ margin: 0 }}>Today’s hearing is recorded as adjourned to this date, the case’s next date moves, and it goes in the case diary.</p>
            </>
          )}
          {form === 'reminder' && (
            <>
              <label className="col" style={{ gap: 4 }}><span className="body-sm">Remind me to</span><input className="input" value={f.title} maxLength={160} onChange={set('title')} /></label>
              <label className="col" style={{ gap: 4 }}><span className="body-sm">When</span><input className="input" type="datetime-local" value={f.at} onChange={set('at')} /></label>
            </>
          )}
          <label className="col" style={{ gap: 4 }}>
            <span className="body-sm">{form === 'note' ? 'Note' : form === 'ai' ? 'What should DifAi draft?' : 'What happened (optional)'}</span>
            <textarea className="input" rows={4} value={f.text} onChange={set('text')} placeholder={form === 'next-date' ? 'Adjourned at the request of the respondent…' : ''} />
          </label>
          {form === 'ai' && <p className="body-sm muted" style={{ margin: 0 }}>Kept on the phone. With signal, one tap opens the Draft page with this filled in; nothing is drafted and no credits are used until you tap.</p>}
          {error && <p className="body-sm" role="alert">{error}</p>}
        </div>
      </Modal>
    </section>
  );
}
