import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useNavigate } from 'react-router-dom';
import { Gate } from './Gate';
import { canReview, reviewErrorText, reviewFromDocument } from '@/lib/review-copy';
import { useEffect, useMemo, useState } from 'react';
import type { DocumentRecord } from '@lexdraft/types';
import { Icon } from '@lexdraft/ui';
import { Modal } from './Modal';
import { useDraft, useMakeDraftCopy } from '@/hooks/useDrafts';
import { useDocument, useDocumentDownloadUrl } from '@/hooks/useDocuments';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { documentNote, openWhatsAppText, shareFileOnWhatsApp } from '@/lib/whatsapp-share';
import { confidentialMark, lockPdf, lockedNote, validPdfPassword } from '@/lib/pdf-lock';
import { PDF_LOCK_OFF, PdfLockOption, type PdfLock } from './PdfLockOption';
import { SecureLinkShare } from './SecureLinkShare';
import { FileView } from './FileView';
import { safeFileName } from '@/lib/doc-name';


interface DocumentViewerModalProps {
  doc: DocumentRecord | null;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Convert a base64 string to a Blob with the given mime, then to an
 *  object URL. The URL is what an <iframe>/<img> can load. */
function base64ToBlobUrl(base64: string, mime: string): string {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], { type: mime || 'application/octet-stream' });
  return URL.createObjectURL(blob);
}

export function DocumentViewerModal({ doc, onClose }: DocumentViewerModalProps) {
  const id = doc?.id ?? null;
  const isDraft = doc?.kind === 'draft' || (!doc?.kind && !doc?.hasFile);

  // Drafts → fetch the saved-draft body. Documents → fetch the full record
  // including the uploaded file blob. Only one of these will actually fire
  // (the other has `enabled: false` thanks to its conditional id).
  const draft = useDraft(isDraft ? id : null);
  const document = useDocument(!isDraft ? id : null);

  // Hold the object URL across renders so we can revoke it on close. Building
  // it inline would leak URLs every time React re-renders the iframe.
  const fileBlobUrl = useMemo(() => {
    const data = document.data;
    if (!data?.fileBase64 || !data.fileMime) return null;
    return base64ToBlobUrl(data.fileBase64, data.fileMime);
  }, [document.data]);

  useEffect(() => {
    return () => {
      if (fileBlobUrl) URL.revokeObjectURL(fileBlobUrl);
    };
  }, [fileBlobUrl]);

  // Stop the active blob URL when the modal closes too - `useEffect` cleanup
  // alone wouldn't fire if the modal goes from open→closed without unmount.
  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!doc) {
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
        setActiveUrl(null);
      }
      return;
    }
    setActiveUrl(fileBlobUrl);
  }, [doc, fileBlobUrl, activeUrl]);

  const open = !!doc;
  const data = document.data;
  const draftData = draft.data;

  // Two storage paths coexist:
  //   - Legacy: file bytes embedded as base64 in the DocumentRecord (small,
  //     in-memory or older uploads). Render via blob URL.
  //   - Presigned: bytes live in S3 / local-disk storage; the API returns a
  //     short-lived presigned URL. Render that URL directly.
  // `hasFile` here means "there's a file attached, somewhere"; the source is
  // resolved below.
  const hasFile = !!data?.hasFile || !!data?.fileBase64;
  const needsPresigned = open && !isDraft && hasFile && !data?.fileBase64;
  const downloadUrlQuery = useDocumentDownloadUrl(id, needsPresigned);

  const isLoading =
    open &&
    (isDraft
      ? draft.isLoading
      : document.isLoading || (needsPresigned && downloadUrlQuery.isLoading));
  const isError =
    open &&
    (isDraft
      ? draft.isError
      : document.isError || (needsPresigned && downloadUrlQuery.isError));

  const isImage = !!data?.fileMime?.startsWith('image/');
  // document-preview: a Word file is shown as PDF pages made by the server.
  const isWord = /wordprocessingml|msword/i.test(data?.fileMime ?? '') || /\.docx?$/i.test(data?.fileName ?? '');
  const wordPreview = useQuery({
    queryKey: ['document-preview', id],
    queryFn: async () => URL.createObjectURL(await api.getBlob(`/documents/${id}/preview`) as Blob),
    enabled: open && !isDraft && hasFile && isWord && !!id,
    staleTime: 5 * 60_000,
    retry: false,
  });
  useEffect(() => () => { if (wordPreview.data) URL.revokeObjectURL(wordPreview.data); }, [wordPreview.data]);
  const isPdf = !!data?.fileMime?.includes('pdf');
  // A Word file whose pages are ready is SHOWN like a PDF (sharing, the PDF
  // lock and downloads still use the original Word file).
  const showAsPdf = isPdf || (isWord && !!wordPreview.data);
  const hasDraftBody = !!(draftData?.editedHtml?.trim() || draftData?.bodyText?.trim());

  // The src used by the iframe/img/download anchor. Prefer the presigned URL
  // when present (newer uploads); fall back to the inline base64 blob URL.
  const previewUrl = isWord ? wordPreview.data ?? null
    : data?.fileBase64 ? fileBlobUrl : downloadUrlQuery.data?.downloadUrl ?? null;

  const downloadFile = () => {
    if (data?.fileBase64 && data.fileName) {
      const url = base64ToBlobUrl(data.fileBase64, data.fileMime ?? 'application/octet-stream');
      const a = window.document.createElement('a');
      a.href = url;
      a.download = data.fileName;
      window.document.body.appendChild(a);
      a.click();
      window.document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }
    // Presigned path: browser handles the download via the URL directly.
    const url = downloadUrlQuery.data?.downloadUrl;
    if (!url || !data?.fileName) return;
    const a = window.document.createElement('a');
    a.href = url;
    a.download = data.fileName;
    a.target = '_blank';
    a.rel = 'noopener';
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
  };

  const me = useAuthStore((s) => s.user?.name);
  const showToast = useUIStore((s) => s.showToast);
  const [sharing, setSharing] = useState(false);
  const [marking, setMarking] = useState(false);
  const navigate = useNavigate();
  const makeCopy = useMakeDraftCopy();
  const [pdfLock, setPdfLock] = useState<PdfLock>(PDF_LOCK_OFF);
  const matter = doc?.case && doc.case !== '-' ? doc.case : null;

  /** The stored file's bytes (inline base64 or the signed download URL). */
  const readFile = async (): Promise<Blob> => {
    if (data?.fileBase64) {
      return (await fetch(`data:${data.fileMime || 'application/octet-stream'};base64,${data.fileBase64}`)).blob();
    }
    const url = downloadUrlQuery.data?.downloadUrl;
    if (!url) throw new Error('no file url');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.blob();
  };

  /** review item 11: a teammate's draft, copied into the caller's own (same
   *  case, no credits) and opened in the editor. */
  const copyDraft = () => {
    if (!draftData) return;
    makeCopy.mutate(draftData.id, {
      onSuccess: (copy) => {
        showToast({ type: 'sage', text: `Copied "${draftData.title}" as your own draft` });
        onClose();
        navigate('/app/draft', { state: { draftId: copy.id } });
      },
      onError: (e) => showToast({ type: 'vermillion', text: e instanceof Error ? e.message : 'Could not make a copy' }),
    });
  };

  /** The draft's Word copy in Documents (the signed URL opens the download). */
  const downloadWordCopy = async () => {
    const wordId = draftData?.wordDocumentId;
    if (!wordId) return;
    try {
      const { downloadUrl } = await api.get<{ downloadUrl: string }>(`/documents/${wordId}/download-url`);
      window.open(downloadUrl, '_blank', 'noopener');
    } catch {
      showToast({ type: 'vermillion', text: 'Could not download the Word copy' });
    }
  };

  /** The file itself to WhatsApp; a draft (no file) goes as text. */
  const shareOnWhatsApp = async () => {
    if (!doc || sharing) return;
    if (!hasFile) {
      const text = draftData?.bodyText?.trim()
        || (draftData?.editedHtml ? new DOMParser().parseFromString(draftData.editedHtml, 'text/html').body.innerText.trim() : '');
      if (text) openWhatsAppText(`${doc.name}${matter ? ` (${matter})` : ''}

${text}`);
      return;
    }
    const fileName = data?.fileName ? safeFileName(data.fileName) : `${safeFileName(doc.name)}.pdf`;
    let note = documentNote(doc.name, matter, me);
    const locking = pdfLock.on && isPdf;
    if (locking && !validPdfPassword(pdfLock.password)) {
      showToast({ type: 'amber', text: 'PDF password must be 4 to 64 characters' });
      return;
    }
    setSharing(true);
    try {
      let blob = await readFile();
      if (locking) {
        try {
          blob = await lockPdf(blob, pdfLock.password, confidentialMark(matter));
        } catch (err) {
          // Never fall back to sending the unlocked file when the advocate asked for a lock.
          showToast({ type: 'cobalt', text: err instanceof Error ? err.message : 'Could not lock the PDF' });
          return;
        }
        note = lockedNote(note);
      }
      const r = await shareFileOnWhatsApp(blob, fileName, note);
      if (r === 'downloaded') showToast({ type: 'sage', text: 'File downloaded. Attach it in the WhatsApp chat.' });
      if (locking) showToast({ type: 'sage', text: `PDF locked. Send the password ${pdfLock.password} to the client separately.` });
    } catch {
      // A lock was asked for: never hand over the unlocked original instead.
      if (locking) {
        showToast({ type: 'cobalt', text: 'Could not read the file to lock it. Try again.' });
        return;
      }
      // The file host refused a direct read (e.g. another origin): download it the normal way instead.
      downloadFile();
      openWhatsAppText(note);
      showToast({ type: 'sage', text: 'File downloaded. Attach it in the WhatsApp chat.' });
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={doc?.name ?? ''}
      eyebrow={doc?.type?.toUpperCase()}
      description={[doc?.case && doc.case !== '-' ? doc.case : '', (data?.createdByName ?? doc?.createdByName) ? `by ${data?.createdByName ?? doc?.createdByName}` : ''].filter(Boolean).join(' · ') || undefined}
      width={920}
      footer={
        <>
          {hasFile && isPdf && (
            <PdfLockOption value={pdfLock} onChange={setPdfLock} disabled={sharing} />
          )}
          {(hasFile || hasDraftBody) && (
            <button type="button" className="btn" onClick={() => void shareOnWhatsApp()} disabled={sharing || isLoading}
              title="Send this to a client or colleague on WhatsApp">
              <Icon name="chat" size={14} /> {sharing ? 'Preparing…' : 'Share on WhatsApp'}
            </button>
          )}
          {hasFile && (
            <button type="button" className="btn" onClick={downloadFile}>
              <Icon name="download" size={14} /> Download original
            </button>
          )}
          {isDraft && draftData?.wordDocumentId && (
            <button type="button" className="btn" onClick={() => void downloadWordCopy()}>
              <Icon name="download" size={14} /> Download Word copy
            </button>
          )}
          {isDraft && draftData && draftData.mine === false && (
            <Gate feature="drafting.basic">
              <button
                type="button" className="btn btn-primary" disabled={makeCopy.isPending}
                title="Make your own copy of this draft, in the same case, to change it (no AI credits)"
                onClick={copyDraft}
              >
                <Icon name="plus" size={14} /> {makeCopy.isPending ? 'Copying…' : 'Make a copy'}
              </button>
            </Gate>
          )}
          {id && doc && canReview({ ...doc, hasFile }) && (
            <Gate feature="drafting.basic">
              <button
                type="button" className="btn btn-primary" disabled={marking}
                title="Mark a copy with the pen (Apple Pencil, finger or mouse) and margin notes; this file is not changed"
                onClick={() => {
                  setMarking(true);
                  reviewFromDocument(id)
                    .then((rid) => { onClose(); navigate(`/app/review/${rid}`); })
                    .catch((e: Error) => showToast({ type: 'amber', text: reviewErrorText(e.message) }))
                    .finally(() => setMarking(false));
                }}
              >
                <Icon name="edit" size={14} /> {marking ? 'Opening…' : 'Mark up'}
              </button>
            </Gate>
          )}
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {/* No outer scroll: the iframe handles its own paging, images are
          contained by maxHeight, and long draft text scrolls inside the
          surrounding modal-shell (90vh). Two stacked scroll regions look
          broken on Windows where each renders its own scrollbar gutter. */}
      <div className={`fm-viewer-stage${hasFile && (showAsPdf || isImage) ? '' : ' is-text'}`}>
        {isLoading && (
          <p className="fm-viewer-msg">
            Loading document<span className="blink" />
          </p>
        )}
        {!isLoading && !isError && hasFile && isWord && wordPreview.isLoading && (
          <p className="fm-viewer-msg">
            Opening the Word file<span className="blink" />
          </p>
        )}
        {isError && (
          <p className="fm-viewer-msg is-error">
            Couldn&apos;t load this document.
          </p>
        )}

        {/* Uploaded PDF / image (shared with Court Mode's saved files). */}
        {!isLoading && !isError && hasFile && (showAsPdf || isImage) && previewUrl && (
          <FileView url={previewUrl} kind={showAsPdf ? 'pdf' : 'image'} name={doc?.name ?? 'Document'} />
        )}

        {/* Uploaded but unsupported preview type - offer download */}
        {!isLoading && !isError && hasFile && !showAsPdf && !isImage && !(isWord && wordPreview.isLoading) && (
          <div className="fm-viewer-file">
            <span className="fm-viewer-file-icon" aria-hidden><Icon name="file" size={26} /></span>
            <div className="fm-viewer-file-name">
              {data?.fileName}
            </div>
            <div className="fm-viewer-meta">
              {data?.fileSize ? formatBytes(data.fileSize) : ''}
              {data?.fileMime ? ` · ${data.fileMime}` : ''}
            </div>
            <p className="body-sm muted" style={{ textAlign: 'center', maxWidth: 360, margin: 0 }}>
              Inline preview isn&apos;t available for this file type. Use Download original to open it in a native viewer.
            </p>
          </div>
        )}

        {/* Draft body (text-based) - existing path */}
        {!isLoading && !isError && !hasFile && draftData && hasDraftBody && (
          <div
            className="court-prose court-prose-paper"
            {...(draftData.editedHtml?.trim()
              ? { dangerouslySetInnerHTML: { __html: draftData.editedHtml } }
              : {})}
          >
            {!draftData.editedHtml?.trim() && draftData.bodyText
              ? draftData.bodyText.split(/\n{2,}/).map((para, i) => (
                  <p key={i}>
                    {para.split('\n').map((line, j, arr) => (
                      <span key={j}>
                        {line}
                        {j < arr.length - 1 && <br />}
                      </span>
                    ))}
                  </p>
                ))
              : null}
          </div>
        )}

        {!isLoading && !isError && !hasFile && (!draftData || !hasDraftBody) && (
          <p className="fm-viewer-msg">
            No preview available for this entry. Drafts created in the editor and uploaded files will show their full content here.
          </p>
        )}
      </div>

      {hasFile && (
        // Long filenames or mimes (e.g. application/vnd.openxmlformats-...)
        // can be one unbroken token; .fm-viewer-meta wraps them.
        <div className="fm-viewer-meta">
          {data?.fileName}
          {typeof data?.fileSize === 'number' ? ` · ${formatBytes(data.fileSize)}` : ''}
          {data?.fileMime ? ` · ${data.fileMime}` : ''}
        </div>
      )}
      {hasFile && doc && (
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
          <SecureLinkShare
            disabled={isLoading}
            documentId={doc.id}
            note={documentNote(doc.name, matter, me).replace('Please find attached', 'Please find')}
            getFile={async () => ({ blob: await readFile(), fileName: safeFileName(data?.fileName || doc.name) })}
          />
        </div>
      )}
      {!hasFile && draftData?.updatedAt && (
        <div className="fm-viewer-meta">
          Last edited · {new Date(draftData.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
          {draftData.mine === false && draftData.authorName ? ` · by ${draftData.authorName}` : ''}
          {draftData.canEdit === false ? ' · Read only: make a copy to change it' : ''}
        </div>
      )}
    </Modal>
  );
}
