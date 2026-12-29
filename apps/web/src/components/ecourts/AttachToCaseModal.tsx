import { useMemo, useState, type FormEvent } from 'react';
import { Modal } from '@/components/Modal';
import { useAttachEcourtsResult, useCases, type CaseListItem } from '@/hooks/useCases';
import { useUIStore } from '@/store/ui';

// =============================================================================
// "Add to an existing case" on an eCourts result (code review item 25). The
// case was typed in by hand before the advocate found it on eCourts: rather
// than a second case, the existing one gets the CNR, then links and syncs
// (hearings, orders, parties, court details) as usual.
// =============================================================================

const CNR_RE = /^[A-Z]{4}[A-Z0-9]{12}$/;

/** A case without a usable CNR: blank, a TEMP-… placeholder or not a CNR. */
export function hasNoCnr(c: Pick<CaseListItem, 'cnr'>): boolean {
  return !CNR_RE.test((c.cnr ?? '').trim().toUpperCase());
}

/**
 * The cases an eCourts result can be added to: live cases with no CNR yet,
 * matching the search text (title, client or court), by title. A case already
 * connected to another CNR is left out; the server refuses it too.
 */
export function attachableCases<T extends Pick<CaseListItem, 'cnr' | 'title' | 'client' | 'court'>>(cases: T[], q = ''): T[] {
  const needle = q.trim().toLowerCase();
  return cases
    .filter(hasNoCnr)
    .filter((c) => !needle || [c.title, c.client, c.court].some((v) => (v ?? '').toLowerCase().includes(needle)))
    .sort((a, b) => (a.title || '').localeCompare(b.title || ''));
}

function errorText(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error ?? e?.message ?? 'Could not add it to that case';
}

export function AttachToCaseModal({
  open,
  onClose,
  cnr,
  court,
  resultTitle,
  onAttached,
}: {
  open: boolean;
  onClose: () => void;
  cnr: string;
  court: 'DC' | 'HC';
  /** "Petitioner v. Respondent" from eCourts, to help pick the right case. */
  resultTitle: string;
  onAttached?: (caseId: string) => void;
}) {
  const cases = useCases(undefined, { enabled: open });
  const attach = useAttachEcourtsResult();
  const showToast = useUIStore((s) => s.showToast);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const options = useMemo(() => attachableCases(cases.data ?? [], q), [cases.data, q]);
  const shown = options.slice(0, 50);

  const close = () => {
    setQ('');
    setPicked(null);
    setError(null);
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!picked) {
      setError('Pick the case to add this to.');
      return;
    }
    setError(null);
    try {
      const r = await attach.mutateAsync({ id: picked, cnr, court });
      showToast({
        type: 'sage',
        text: r.status === 'pending' ? r.message : `Added to "${r.case?.title || 'the case'}" and synced from eCourts`,
      });
      onAttached?.(picked);
      close();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Add to an existing case"
      eyebrow={`CNR ${cnr}`}
      description={`${resultTitle}. The case you pick gets this CNR and its court details, then syncs from eCourts.`}
      width={520}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!picked || attach.isPending}>
            {attach.isPending ? 'Adding…' : 'Add to this case'}
          </button>
        </>
      )}
    >
      <div className="col" style={{ gap: 10 }}>
        <input
          className="input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search your cases by title, client or court"
          aria-label="Search your cases"
          autoFocus
        />
        {cases.isLoading ? <p className="body-sm muted">Loading your cases…</p> : null}
        {!cases.isLoading && options.length === 0 ? (
          <p className="body-sm muted">
            {q.trim() ? 'No case without a CNR matches that.' : 'All your cases already have a CNR. Use Add Case to make a new one.'}
          </p>
        ) : null}
        {shown.length > 0 ? (
          <div role="radiogroup" aria-label="Cases without a CNR" className="col" style={{ gap: 4, maxHeight: 320, overflowY: 'auto' }}>
            {shown.map((c) => (
              <label key={c.id} className="row" style={{ gap: 8, alignItems: 'flex-start', padding: '6px 4px', cursor: 'pointer' }}>
                <input type="radio" name="attach-case" checked={picked === c.id} onChange={() => setPicked(c.id)} />
                <span className="col" style={{ gap: 2 }}>
                  <span className="body-md">{c.title || 'Untitled case'}</span>
                  <span className="body-sm muted">{[c.client, c.court].filter(Boolean).join(' · ') || 'No client or court yet'}</span>
                </span>
              </label>
            ))}
            {options.length > shown.length ? (
              <p className="body-sm muted">{options.length - shown.length} more. Search to narrow the list.</p>
            ) : null}
          </div>
        ) : null}
        <p className="body-sm muted" style={{ margin: 0 }}>Only cases without a CNR are listed.</p>
        {error ? <p className="body-sm" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
}
