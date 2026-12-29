import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { Task } from '@lexdraft/types';
import { Icon } from '@lexdraft/ui';
import { useCreateDocument, useDocuments } from '@/hooks/useDocuments';
import { taskErrorText, useSendBackTask, useSubmitTask } from '@/hooks/useTasks';
import { MAX_UPLOAD_BYTES, toUploadable, uploadAccept } from '@/lib/image-upload';
import { useUIStore } from '@/store/ui';
import { Field, Modal } from './Modal';

// =============================================================================
// task-review (migration 0143): the assignee hands the work in (a note, and
// documents from the case or a new upload filed to the task's case), and the
// reviewer sends it back with a comment. Approve needs no dialog.
// =============================================================================

interface PickedFile { name: string; mime: string; size: number; base64: string }

function readFileAsBase64(file: File): Promise<PickedFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Could not read the file'));
        return;
      }
      const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve({ name: file.name, mime: file.type || 'application/octet-stream', size: file.size, base64 });
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsDataURL(file);
  });
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const reviewerOf = (task: Task) => task.createdByName && task.needsApproval ? task.createdByName : 'a firm admin';

export function SubmitForReviewModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const submit = useSubmitTask();
  const createDoc = useCreateDocument();
  const documents = useDocuments();
  const showToast = useUIStore((s) => s.showToast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [file, setFile] = useState<PickedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);

  // The case's own documents when the task has a case; else every document.
  const caseDocs = useMemo(() => {
    const all = (documents.data ?? []).filter((d) => !!d.id);
    if (!task) return [];
    if (task.caseId) return all.filter((d) => d.caseId === task.caseId);
    if (task.case.trim()) return all.filter((d) => d.case === task.case);
    return all;
  }, [documents.data, task]);

  const reset = () => {
    setNote('');
    setChosen([]);
    setFile(null);
    setReading(false);
    if (fileRef.current) fileRef.current.value = '';
  };
  const close = () => {
    reset();
    onClose();
  };

  const onPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target.files?.[0];
    if (!input) return;
    setReading(true);
    try {
      const f = await toUploadable(input);
      if (f.size > MAX_UPLOAD_BYTES) {
        showToast({ type: 'amber', text: `File too large (${sizeLabel(f.size)}). The limit is 12 MB.` });
        return;
      }
      setFile(await readFileAsBase64(f));
    } catch (err) {
      showToast({ type: 'vermillion', text: err instanceof Error ? err.message : 'Could not read the file' });
    } finally {
      setReading(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setSaving(true);
    try {
      const documentIds = [...chosen];
      if (file) {
        // The usual Documents upload, filed to the task's case.
        const doc = await createDoc.mutateAsync({
          name: file.name, type: 'Work submitted', case: task.case, updated: 'just now',
          ...(task.caseId ? { caseId: task.caseId } : {}),
          fileName: file.name, fileMime: file.mime, fileSize: file.size, fileBase64: file.base64,
        });
        if (doc.id) documentIds.push(doc.id);
      }
      await submit.mutateAsync({ id: task.id, note: note.trim(), documentIds });
      showToast({ type: 'sage', text: `Submitted for review. ${reviewerOf(task).replace(/^a /, 'A ')} will be told.` });
      close();
    } catch (err) {
      showToast({ type: 'vermillion', text: taskErrorText(err, 'Could not submit the task. Try again.') });
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || reading;
  return (
    <Modal
      open={!!task}
      onClose={close}
      eyebrow="Submit for review"
      title={task?.title ?? ''}
      description={task ? `${reviewerOf(task).replace(/^a /, 'A ')} will be asked to approve it or send it back.` : undefined}
      onSubmit={onSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {saving ? 'Submitting…' : reading ? 'Reading file…' : 'Submit for review'}
          </button>
        </>
      }
    >
      <Field label="NOTE" wide>
        <textarea
          className="input"
          rows={3}
          style={{ height: 'auto' }}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What did you do? Anything the reviewer should look at first?"
          autoFocus
        />
      </Field>
      <Field label={task?.case ? `DOCUMENTS IN ${task.case.toUpperCase()}` : 'DOCUMENTS'} wide>
        {documents.isLoading ? (
          <p className="body-sm muted" style={{ margin: 0 }}>Loading documents…</p>
        ) : caseDocs.length === 0 ? (
          <p className="body-sm muted" style={{ margin: 0 }}>No documents in this case yet. Upload the file below.</p>
        ) : (
          <div className="col" style={{ gap: 6, maxHeight: 180, overflowY: 'auto' }} role="group" aria-label="Link documents">
            {caseDocs.map((d) => (
              <label key={d.id} className="row body-sm" style={{ gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={chosen.includes(d.id!)}
                  onChange={(e) => setChosen((c) => (e.target.checked ? [...c, d.id!] : c.filter((x) => x !== d.id)))}
                />
                <span style={{ overflowWrap: 'anywhere' }}>{d.name}</span>
                <span className="muted">{d.parentDraftId ? 'Draft' : d.type}</span>
              </label>
            ))}
          </div>
        )}
      </Field>
      <Field label="UPLOAD A FILE" wide>
        <input ref={fileRef} type="file" accept={uploadAccept()} onChange={(e) => void onPick(e)} style={{ display: 'none' }} />
        {file ? (
          <div className="row body-sm" style={{ gap: 8, alignItems: 'center' }}>
            <Icon name="file" size={14} />
            <span style={{ overflowWrap: 'anywhere' }}>{file.name}</span>
            <span className="muted">{sizeLabel(file.size)}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ''; }}>Remove</button>
          </div>
        ) : (
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={reading}>
            <Icon name="upload" size={13} /> Choose a file
          </button>
        )}
        <p className="body-sm muted" style={{ margin: '6px 0 0' }}>
          {task?.case ? `It is saved in Documents under ${task.case}.` : 'It is saved in Documents.'}
        </p>
      </Field>
    </Modal>
  );
}

export function SendBackModal({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const sendBack = useSendBackTask();
  const showToast = useUIStore((s) => s.showToast);
  const [comment, setComment] = useState('');
  const close = () => {
    setComment('');
    onClose();
  };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!task || !comment.trim()) return;
    try {
      await sendBack.mutateAsync({ id: task.id, comment: comment.trim() });
      showToast({ type: 'cobalt', text: `Sent back to ${task.assigneeName ?? 'the assignee'}` });
      close();
    } catch (err) {
      showToast({ type: 'vermillion', text: taskErrorText(err, 'Could not send the task back. Try again.') });
    }
  };
  return (
    <Modal
      open={!!task}
      onClose={close}
      eyebrow="Send back"
      title={task?.title ?? ''}
      description="The task goes back to In progress. Say what needs to change."
      onSubmit={onSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={sendBack.isPending || !comment.trim()}>
            {sendBack.isPending ? 'Sending…' : 'Send back'}
          </button>
        </>
      }
    >
      <Field label="COMMENT" required wide>
        <textarea
          className="input"
          rows={4}
          style={{ height: 'auto' }}
          maxLength={2000}
          required
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="e.g. Add the limitation point and the 2024 judgment."
          autoFocus
        />
      </Field>
    </Modal>
  );
}
