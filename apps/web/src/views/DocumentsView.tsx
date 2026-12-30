import { useFirmWorking, workingLine } from '@/hooks/usePresence';
import { MatterLink } from '@/components/MatterLink';
import { docWhen } from '@/lib/time-ago';
import { makerLine, nestDocuments } from '@/lib/doc-tree';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, EmptyState, ErrorState } from '@lexdraft/ui';
import { FAB } from '@/components/FAB';
import { useBinnedDocuments, useDeleteDocument, useDocuments, useRestoreDocument } from '@/hooks/useDocuments';
import { BIN_REVOKES_LINKS } from '@/lib/share-link';
import { DocumentsBin } from '@/components/DocumentsBin';
import { useDeleteDraft } from '@/hooks/useDrafts';
import type { DocumentRecord } from '@lexdraft/types';
import { NewDocumentModal } from '@/components/NewDocumentModal';
import { DocumentViewerModal } from '@/components/DocumentViewerModal';
import { EditDocumentModal } from '@/components/EditDocumentModal';
import { SendForSignatureModal } from '@/components/SendForSignatureModal';
import { Gate } from '@/components/Gate';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { usePagination } from '@/hooks/usePagination';
import { useConfirm } from '@/components/ConfirmDialog';
import { canEditInDifai } from '@/lib/imported-docs';
import { canReview, reviewErrorText, reviewFromDocument } from '@/lib/review-copy';
import { useUIStore } from '@/store/ui';

interface FolderDef {
  id: string;
  label: string;
  match: ((doc: DocumentRecord) => boolean) | null;
}

const FOLDERS: FolderDef[] = [
  { id: 'all', label: 'All', match: null },
  {
    id: 'pleadings',
    label: 'Pleadings',
    match: (d) => /plaint|petition|written statement|ws\b/i.test(d.type),
  },
  { id: 'notices', label: 'Notices', match: (d) => /notice/i.test(d.type) },
  { id: 'affidavits', label: 'Affidavits', match: (d) => /affidavit/i.test(d.type) },
  { id: 'contracts', label: 'Contracts', match: (d) => /contract|agreement|deed/i.test(d.type) },
  { id: 'receipts', label: 'Receipts', match: (d) => /receipt|invoice|bill/i.test(d.type) },
];

interface ChipDef {
  id: string;
  label: string;
  test: ((doc: DocumentRecord) => boolean) | null;
}

const CHIPS: ChipDef[] = [
  { id: 'all', label: 'All', test: null },
  { id: 'plaint', label: 'Plaint', test: (d) => /plaint/i.test(d.type) },
  { id: 'ws', label: 'WS', test: (d) => /\bws\b|written statement/i.test(d.type) },
  { id: 'affidavit', label: 'Affidavit', test: (d) => /affidavit/i.test(d.type) },
  { id: 'bail', label: 'Bail', test: (d) => /bail/i.test(d.type) },
  { id: 'notice', label: 'Notice', test: (d) => /notice/i.test(d.type) },
];

/** A draft saved before titles skipped gaps can be named "[advocate name
 *  to be provided]"; show its type and matter instead (walk 12). */
export function shownName(d: Pick<DocumentRecord, 'name' | 'type' | 'case'>): string {
  if (!/^\s*\[[^\]]*\]\s*$/.test(d.name)) return d.name;
  return d.case ? `${d.type} · ${d.case}` : d.type;
}

function statusFor(doc: DocumentRecord): { label: string; cls: string } {
  const t = doc.type.toLowerCase();
  if (/final|signed|filed/i.test(t)) return { label: 'Filed', cls: 'is-solid' };
  if (/draft/i.test(t)) return { label: 'Draft', cls: 'is-dashed' };
  if (/notice/i.test(t)) return { label: 'Sent', cls: 'is-strong' };
  return { label: doc.type.toUpperCase(), cls: 'is-muted' };
}

export function DocumentsView() {
  const docs = useDocuments();
  const navigate = useNavigate();
  const [folder, setFolder] = useState<string>('all');
  const [chip, setChip] = useState<string>('all');
  // Once a type chip has been used in this folder the row stays, so tapping
  // "All" never removes the button that has focus (VoiceOver/keyboard).
  const [chipRowKept, setChipRowKept] = useState(false);
  const [query, setQuery] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState<DocumentRecord | null>(null);
  const [editing, setEditing] = useState<DocumentRecord | null>(null);
  const [signing, setSigning] = useState<DocumentRecord | null>(null);
  const deleteDocument = useDeleteDocument();
  const restoreDocument = useRestoreDocument();
  const deleteDraft = useDeleteDraft();
  // The Bin (deleted documents, 30 days) replaces the list while it's open.
  const [showBin, setShowBin] = useState(false);
  const bin = useBinnedDocuments();
  const binCount = bin.data?.items.length ?? 0;
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);

  const handleEdit = (d: DocumentRecord) => {
    if (d.draftReadOnly) {
      // review item 11: a teammate's draft opens read-only ("Make a copy" there).
      setViewing(d);
      return;
    }
    if (d.draftId) {
      // an imported document's edited Word copy: edit its draft
      navigate('/app/draft', { state: { draftId: d.draftId } });
      return;
    }
    if (d.kind === 'draft') {
      // Drafts edit by loading them into the drafting workspace, not in a
      // metadata-only dialog.
      navigate('/app/draft', { state: { draftId: d.id } });
      return;
    }
    setEditing(d);
  };

  const handleDelete = async (d: DocumentRecord) => {
    if (!d.id) return;
    const isDraft = d.kind === 'draft';
    const ok = await confirm({
      title: `Delete ${isDraft ? 'draft' : 'document'}?`,
      message: isDraft
        ? `"${d.name}" will be permanently removed from your saved drafts. The AI quota credit isn't refunded.`
        : `"${d.name}" will move to the Bin, where you can restore it for 30 days.${d.draftId ? ' Its editable draft is deleted.' : ''}${d.hasFile ? BIN_REVOKES_LINKS : ''}`,
      confirmLabel: isDraft ? 'Delete' : 'Move to Bin',
      danger: true,
    });
    if (!ok) return;
    try {
      if (isDraft) {
        await deleteDraft.mutateAsync(d.id);
        showToast({ type: 'sage', text: `Deleted "${d.name}"` });
      } else {
        const id = d.id;
        await deleteDocument.mutateAsync(id);
        if (d.draftId) await deleteDraft.mutateAsync(d.draftId);
        showToast({
          type: 'sage',
          text: `Moved "${d.name}" to the Bin`,
          action: {
            label: 'Undo',
            onClick: () => restoreDocument.mutate(id, {
              onSuccess: () => showToast({ type: 'sage', text: `Restored "${d.name}"` }),
              onError: () => showToast({ type: 'vermillion', text: 'Could not restore' }),
            }),
          },
        });
      }
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as Error).message
        ?? 'Could not delete';
      showToast({ type: 'vermillion', text: msg });
    }
  };

  const all = docs.data ?? [];

  const counts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const f of FOLDERS) {
      map[f.id] = f.match ? all.filter(f.match).length : all.length;
    }
    return map;
  }, [all]);

  // Type chips that would show something in the open folder. The chip row
  // only appears when there are two kinds to choose between (or a chip is
  // on), so it doesn't repeat the folder list with filters that match
  // nothing (walk 10, Document Vault).
  const chipHits = useMemo(() => {
    const folderDef = FOLDERS.find((f) => f.id === folder);
    const inFolder = folderDef?.match ? all.filter(folderDef.match) : all;
    const map: Record<string, number> = {};
    for (const c of CHIPS) map[c.id] = c.test ? inFolder.filter(c.test).length : inFolder.length;
    return map;
  }, [all, folder]);
  const usefulChips = CHIPS.filter((c) => c.test && (chipHits[c.id] ?? 0) > 0);
  // A real choice: two kinds with documents, and at least one of them narrows
  // the list (one "Bail affidavit" lights both chips but they show the same).
  const narrows = usefulChips.some((c) => (chipHits[c.id] ?? 0) < (chipHits.all ?? 0));
  const showChips = chip !== 'all' || chipRowKept || (usefulChips.length >= 2 && narrows);

  const filtered = useMemo(() => {
    const folderDef = FOLDERS.find((f) => f.id === folder);
    const chipDef = CHIPS.find((c) => c.id === chip);
    const q = query.trim().toLowerCase();
    return all.filter((d) => {
      if (folderDef?.match && !folderDef.match(d)) return false;
      if (chipDef?.test && !chipDef.test(d)) return false;
      if (q && !d.name.toLowerCase().includes(q) && !d.case.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, folder, chip, query]);

  // team-docs: copies right under their original, with who made them.
  const rows = useMemo(() => nestDocuments(filtered), [filtered]);
  const working = useFirmWorking();
  const depthOf = useMemo(() => new Map(rows.map((r) => [r.doc, r.depth])), [rows]);
  const pager = usePagination(rows.map((r) => r.doc));

  return (
    <div className="col stagger fm-view fm-docs">
      <PageHeader
        title="Document Vault"
        description="Every pleading, notice, contract and receipt across your matters."
        meta={docs.data ? `${all.length} documents` : undefined}
        actions={<>
          <button
            className="btn"
            type="button"
            onClick={() => setModalOpen(true)}
          >
            <Icon name="upload" size={14} /> Upload
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => navigate('/app/draft')}
          >
            <Icon name="plus" size={14} /> New draft
          </button>
        </>}
      />

      <div className="fm-docs-grid">
        {/* Folder rail (a tab strip below 1200px) */}
        <nav className="fm-folders" aria-label="Folders">
          <div className="fm-eyebrow">Folders</div>
          {FOLDERS.map((f) => {
            const active = !showBin && folder === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => { setFolder(f.id); setShowBin(false); setChipRowKept(false); }}
                className={`fm-folder${active ? ' is-active' : ''}`}
                aria-pressed={active}
              >
                <Icon name="documents" size={14} />
                <span className="fm-folder-label">{f.label}</span>
                <span className="fm-folder-count">{counts[f.id] ?? 0}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowBin(true)}
            className={`fm-folder${showBin ? ' is-active' : ''}`}
            aria-pressed={showBin}
            title="Deleted documents, restorable for 30 days"
          >
            <Icon name="trash" size={14} />
            <span className="fm-folder-label">Bin</span>
            <span className="fm-folder-count">{binCount}</span>
          </button>
        </nav>

        {showBin && (
          <div className="fm-docs-main">
            <DocumentsBin />
          </div>
        )}

        {/* Right side: search + chips + table */}
        <div className="fm-docs-main" style={showBin ? { display: 'none' } : undefined}>
          <div className="fm-toolbar">
            <div className="fm-search">
              <input
                className="input"
                type="search"
                placeholder="Search by filename or matter…"
                aria-label="Search documents"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <span className="fm-search-icon"><Icon name="search" size={14} /></span>
            </div>
          </div>

          {showChips && (
          <div className="fm-chips" role="group" aria-label="Document type">
            {CHIPS.filter((c) => !c.test || (chipHits[c.id] ?? 0) > 0 || chip === c.id).map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip${chip === c.id ? ' active' : ''}`}
                aria-pressed={chip === c.id}
                onClick={() => { setChip(c.id); setChipRowKept(true); }}
              >
                {c.label}
              </button>
            ))}
          </div>
          )}

          <div className="card fm-docs-card">
            {docs.isLoading && (
              <p className="fm-loading">
                Loading documents<span className="blink" />
              </p>
            )}
            {docs.isError && (
              <div style={{ padding: 'var(--space-6)' }}>
                <ErrorState
                  variant="inline"
                  title="Couldn't load documents"
                  description="Check your connection and try again."
                />
              </div>
            )}
            {docs.data && (
              <div className="fm-scroll">
                <table className="tbl tbl-fit docs-tbl fm-tbl">
                  <colgroup>
                    <col style={{ width: 'auto' }} />
                    <col style={{ width: 160 }} />
                    <col style={{ width: 112 }} />
                    <col style={{ width: 136 }} />
                    <col style={{ width: 104 }} />
                    <col style={{ width: 112 }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Case</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pager.slice.map((d) => {
                      const depth = depthOf.get(d) ?? 0;
                      const status = statusFor(d);
                      const key = d.id ?? `${d.name}-${d.updated}`;
                      const docId = d.id ?? '';
                      const isDraft = d.kind === 'draft';
                      return (
                        <tr
                          key={key}
                          className="docs-row"
                          role="button"
                          tabIndex={0}
                          aria-label={`Open ${shownName(d)}`}
                          onClick={() => setViewing(d)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setViewing(d);
                            }
                          }}
                        >
                          <td>
                            <div className="fm-doc-name" title={shownName(d)} style={depth ? { paddingLeft: depth * 22 } : undefined}>
                              {depth > 0 && <span aria-hidden style={{ color: 'var(--text-tertiary)', marginRight: 2 }}>↳</span>}
                              <span className={`fm-doc-icon${isDraft ? ' is-draft' : ''}`} aria-hidden>
                                <Icon name={isDraft ? 'draft' : 'file'} size={15} />
                              </span>
                              <span className="fm-doc-text">
                                <span className="fm-doc-title" style={{ display: 'block' }}>{shownName(d)}</span>
                                <span className="fm-doc-type" style={{ display: 'block' }}>
                                  {[makerLine(d, depth > 0), isDraft ? 'Saved draft' : d.hasFile ? 'File attached' : 'Record only'].filter(Boolean).join(' · ')}
                                  {workingLine(working, [`doc:${docId}`, `draft:${docId}`]) && (
                                    <strong style={{ display: 'block', whiteSpace: 'normal' }}>● {workingLine(working, [`doc:${docId}`, `draft:${docId}`])}</strong>
                                  )}
                                </span>
                              </span>
                            </div>
                          </td>
                          <td title={d.case}>
                            <div className="fm-ellip"><MatterLink caseId={d.caseId} label={d.case} /></div>
                          </td>
                          <td title={d.type}>
                            <div className="fm-ellip">{d.type}</div>
                          </td>
                          <td>
                            <span className={`fm-pill ${status.cls}`}>{status.label}</span>
                          </td>
                          <td><span className="fm-date">{docWhen(d)}</span></td>
                          <td onClick={(e) => e.stopPropagation()}>
                            <div className="fm-doc-actions">
                              {d.hasFile && docId && (
                                <Gate feature="esign.send">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-ghost"
                                    onClick={() => setSigning(d)}
                                    title="Send for electronic signature"
                                    aria-label={`Send ${d.name} for signature`}
                                  >
                                    <Icon name="check" size={13} />
                                  </button>
                                </Gate>
                              )}
                              {docId && (d.reviewId || canReview(d)) && (
                                <Gate feature="drafting.basic">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-ghost"
                                    onClick={() => (d.reviewId
                                      ? navigate(`/app/review/${d.reviewId}`)
                                      : reviewFromDocument(docId).then((id) => navigate(`/app/review/${id}`))
                                        .catch((e: Error) => showToast({ type: 'amber', text: reviewErrorText(e.message) })))}
                                    title={d.reviewId ? 'Open review' : 'Review: mark a copy with a pen and margin notes'}
                                    aria-label={`${d.reviewId ? 'Open review' : 'Review'}: ${d.name}`}
                                  >
                                    <Icon name="edit" size={13} />
                                  </button>
                                </Gate>
                              )}
                              {docId && canEditInDifai(d) && (
                                <Gate feature="drafting.basic">
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-ghost"
                                    onClick={() => navigate('/app/draft', { state: { openDocumentId: docId } })}
                                    title="Edit in DifAi (your file is kept as it is)"
                                    aria-label={`Edit ${d.name} in DifAi`}
                                  >
                                    <Icon name="draft" size={13} />
                                  </button>
                                </Gate>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => handleEdit(d)}
                                disabled={!docId}
                                title={d.draftReadOnly ? "A teammate's draft: open it to read or make a copy" : d.kind === 'draft' || d.draftId ? 'Edit draft' : 'Edit metadata'}
                                aria-label={`Edit ${d.name}`}
                              >
                                <Icon name="edit" size={13} />
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                onClick={() => handleDelete(d)}
                                disabled={!docId || !!d.draftReadOnly || deleteDocument.isPending || deleteDraft.isPending}
                                title={d.draftReadOnly ? "Only its author or a firm admin can delete this draft" : 'Delete'}
                                aria-label={`Delete ${d.name}`}
                              >
                                <Icon name="trash" size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={6} data-span="all">
                          <EmptyState
                            variant="inline"
                            title={docs.data && docs.data.length === 0 ? 'No documents yet' : 'No documents match'}
                            description={
                              docs.data && docs.data.length === 0
                                ? 'Upload a pleading, notice, or contract to start the matter record.'
                                : 'Try a different folder or clear the search.'
                            }
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {docs.data && (
              <div className="fm-tbl-foot">
                <Pagination
                  page={pager.page}
                  totalPages={pager.totalPages}
                  total={pager.total}
                  pageSize={pager.pageSize}
                  onChange={pager.setPage}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <NewDocumentModal open={modalOpen} onClose={() => setModalOpen(false)} />
      <FAB ariaLabel="Upload document" onClick={() => setModalOpen(true)}>
        <Icon name="upload" size={22} />
      </FAB>
      <DocumentViewerModal doc={viewing} onClose={() => setViewing(null)} />
      <EditDocumentModal doc={editing} onClose={() => setEditing(null)} />
      {signing?.id && (
        <SendForSignatureModal
          open={!!signing}
          onClose={() => setSigning(null)}
          documentId={signing.id}
          documentName={signing.name}
        />
      )}
    </div>
  );
}
