import { useNavigate } from 'react-router-dom';
import { toUploadable, uploadAccept } from '@/lib/image-upload';
import { useConfirm } from './ConfirmDialog';
import { canReview, reviewErrorText, reviewFromDocument } from '@/lib/review-copy';
import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Icon } from '@lexdraft/ui';
import { useCreateDocument } from '@/hooks/useDocuments';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';
import { MatterSelect, type MatterChoice } from './MatterSelect';

interface Props {
  open: boolean;
  onClose: () => void;
  /** The matter to file under, by title (picked in the list when it matches). */
  defaultCase?: string;
  /** doc-sync: the same matter by id, when the caller has it (case page). */
  defaultCaseId?: string;
}

const MAX_FILE_BYTES = 12 * 1024 * 1024; // 12 MB binary, ~16 MB base64.
// iPhone / iPad: no HEIC in the list, so iOS hands over a JPEG. Mac / Windows:
// HEIC is accepted and converted to JPEG before upload (lib/image-upload).
const ACCEPTED = uploadAccept();

interface PickedFile {
  name: string;
  mime: string;
  size: number;
  base64: string;
}

function readFileAsBase64(file: File): Promise<PickedFile> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Could not read file'));
        return;
      }
      // Strip the "data:<mime>;base64," prefix - backend stores raw base64.
      const base64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve({
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        base64,
      });
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Heuristic: derive a display "type" from the original filename if the
 *  user hasn't typed one. Lets the registry rows still get a useful chip
 *  for arbitrary scanned uploads. */
function inferType(filename: string): string {
  const lower = filename.toLowerCase();
  if (/plaint/.test(lower)) return 'Plaint';
  if (/written.statement|\bws\b/.test(lower)) return 'WS';
  if (/affidavit/.test(lower)) return 'Affidavit';
  if (/notice/.test(lower)) return 'Notice';
  if (/contract|agreement|deed/.test(lower)) return 'Contract';
  if (/invoice|receipt|bill/.test(lower)) return 'Receipt';
  if (/vakalat/.test(lower)) return 'Vakalatnama';
  if (/petition/.test(lower)) return 'Petition';
  const ext = lower.match(/\.([a-z0-9]+)$/)?.[1];
  if (ext === 'pdf') return 'PDF';
  if (ext === 'doc' || ext === 'docx') return 'Word document';
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp' || ext === 'heic') return 'Scan';
  return 'Other';
}

export function NewDocumentModal({ open, onClose, defaultCase, defaultCaseId }: Props) {
  const create = useCreateDocument();
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const initialMatter = (): MatterChoice => ({ caseId: defaultCaseId ?? null, label: defaultCase ?? '' });
  const [matter, setMatter] = useState<MatterChoice>(initialMatter);
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const reset = () => {
    setName('');
    setType('');
    setMatter(initialMatter());
    setPicked(null);
    setReading(false);
    setDragActive(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = async (input: File | undefined) => {
    if (!input) return;
    setReading(true);
    // HEIC → JPEG, an over-size photo → a smaller JPEG (else the file itself).
    const file = await toUploadable(input);
    setReading(false);
    if (file.size > MAX_FILE_BYTES) {
      showToast({
        type: 'amber',
        text: `File too large - ${formatBytes(file.size)}. Max 12 MB.`,
      });
      return;
    }
    setReading(true);
    try {
      const data = await readFileAsBase64(file);
      setPicked(data);
      // Auto-fill empty name + type from the file metadata.
      if (!name.trim()) setName(file.name);
      if (!type.trim()) setType(inferType(file.name));
    } catch (err) {
      showToast({
        type: 'vermillion',
        text: err instanceof Error ? err.message : 'Could not read file',
      });
    } finally {
      setReading(false);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    void handleFile(file);
  };

  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  const onDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    void handleFile(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await create.mutateAsync({
        name: name.trim() || picked?.name || 'Untitled document',
        type: type.trim() || (picked ? inferType(picked.name) : 'Other'),
        case: matter.label.trim(),
        ...(matter.caseId ? { caseId: matter.caseId } : {}),
        updated: 'just now',
        ...(picked
          ? {
              fileName: picked.name,
              fileMime: picked.mime,
              fileSize: picked.size,
              fileBase64: picked.base64,
            }
          : {}),
      });
      showToast({
        type: 'sage',
        text: picked
          ? `Uploaded "${created.name}" (${formatBytes(picked.size)})`
          : `Document "${created.name}" added`,
      });
      reset();
      onClose();
      // case-markup: straight into the pen screen if they want to mark it now.
      if (created.id && picked && canReview({ hasFile: true, fileName: picked.name, fileMime: picked.mime })) {
        const now = await confirm({
          title: 'Mark it up now?',
          message: 'Open it to mark with the pen (Apple Pencil, finger or mouse) and add margin notes. The uploaded file is kept as it is.',
          confirmLabel: 'Mark up now',
          cancelLabel: 'Later',
        });
        if (now) {
          try {
            navigate(`/app/review/${await reviewFromDocument(created.id)}`);
          } catch (e) {
            showToast({ type: 'amber', text: reviewErrorText((e as Error).message) });
          }
        }
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as Error).message
        ?? 'Failed to add document';
      showToast({ type: 'vermillion', text: msg });
    }
  };

  const dropzoneStyle = {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: '24px 16px',
    minHeight: 140,
    borderRadius: 'var(--radius-md)',
    border: dragActive
      ? '2px dashed var(--text-primary)'
      : '2px dashed var(--border-default)',
    background: dragActive ? 'var(--bg-surface-2)' : 'var(--bg-surface)',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    textAlign: 'center' as const,
    transition: 'border-color 150ms ease, background 150ms ease',
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Add document"
      title="Upload or register a document"
      description="Drop a file to attach a physical document, or skip the file to register metadata only."
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={create.isPending || reading}>
            {create.isPending ? 'Saving…' : reading ? 'Reading file…' : picked ? 'Upload document' : 'Add document'}
          </button>
        </>
      }
    >
      <Field label="FILE" wide>
        {!picked ? (
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragEnter={onDragOver}
            onDragLeave={onDragLeave}
            style={dropzoneStyle}
          >
            <Icon name="upload" size={20} />
            <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-primary)' }}>
              {dragActive ? 'Drop to attach' : 'Drag a file here, or click to browse'}
            </div>
            <div className="mono" style={{ fontSize: 11, letterSpacing: '0.12em', color: 'var(--text-tertiary)' }}>
              PDF · DOCX · IMAGES · UP TO 12 MB
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED}
              style={{ display: 'none' }}
              onChange={onPick}
            />
          </div>
        ) : (
          <div
            className="row"
            style={{
              gap: 12,
              padding: '12px 14px',
              border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-surface)',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-surface-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-primary)',
                flexShrink: 0,
              }}
            >
              <Icon name="documents" size={16} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 500,
                  color: 'var(--text-primary)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={picked.name}
              >
                {picked.name}
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--text-tertiary)', letterSpacing: '0.08em' }}>
                {formatBytes(picked.size)} · {picked.mime || 'unknown type'}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => {
                setPicked(null);
                if (fileInputRef.current) fileInputRef.current.value = '';
              }}
              title="Remove file"
            >
              <Icon name="close" size={12} /> Remove
            </button>
          </div>
        )}
      </Field>

      <Field label="DOCUMENT NAME" required wide>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Plaint - Mehta v. Skyline.pdf"
          required
          autoFocus
        />
      </Field>
      <div className="form-row">
        <Field label="TYPE" required>
          <input
            className="input"
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="e.g. Plaint, Notice, Affidavit"
            required
          />
        </Field>
        <Field label="MATTER" hint="Optional">
          <MatterSelect value={matter} onChange={setMatter} enabled={open} />
        </Field>
      </div>
    </Modal>
  );
}
