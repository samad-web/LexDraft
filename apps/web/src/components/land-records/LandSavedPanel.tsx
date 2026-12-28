import { useEffect, useState } from 'react';
import { useLandSavedCopies, useRemoveSavedLandCopy, type LandResult, type LandSavedCopy } from '@/hooks/useLandRecords';
import { LandResultPanel, fetchedOn } from './LandResultPanel';
import { Spinner, errorText, landMeta } from './LandUi';

// The firm's saved land records: the latest copy of every record anyone in the
// firm fetched, kept automatically. Opens without eservices.tn.gov.in, so the
// advocate still has the record when the site is down. Found by village,
// taluk or survey / patta number - never by owner name.

const savedResult = (c: LandSavedCopy): LandResult => ({ title: c.label, fields: [], sections: [], text: '', hasPdf: true, source: 'document' });

export function LandSavedPanel({ onSearchLive }: { onSearchLive: (c: LandSavedCopy) => void }) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);
  const copies = useLandSavedCopies(q);
  const remove = useRemoveSavedLandCopy();
  const [openCopy, setOpenCopy] = useState<LandSavedCopy | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (openCopy) {
    return (
      <div className="col" style={{ gap: 12 }}>
        <div><button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenCopy(null)}>← All saved copies</button></div>
        <LandResultPanel
          source={{ savedId: openCopy.id, fetchedAt: openCopy.fetchedAt }}
          service={openCopy.service}
          result={savedResult(openCopy)}
          onSearchAgain={() => onSearchLive(openCopy)}
          searchAgainLabel="Fetch the latest from Land Records"
        />
      </div>
    );
  }

  const onDelete = (c: LandSavedCopy): void => {
    if (!window.confirm(`Delete the saved copy "${c.label}"? Copies filed in matters are not affected.`)) return;
    setMessage(null);
    remove.mutate(c.id, {
      onSuccess: () => setMessage('Saved copy deleted.'),
      onError: (err) => setMessage(errorText(err, 'Could not delete the saved copy.')),
    });
  };

  const items = copies.data ?? [];
  return (
    <div className="card col lr-card" style={{ gap: 14, padding: 18 }}>
      <div className="col" style={{ gap: 4 }}>
        <h2 className="lr-card-title">Saved copies</h2>
        <span className="lr-note">
          Every Patta, A-Register, FMB, poramboke and TSLR record your firm fetches is kept here (the latest copy of each land).
          They open even when eservices.tn.gov.in is down. Each shows the date it was fetched.
        </span>
      </div>
      <input
        className="input"
        type="search"
        placeholder="Search by village, taluk, survey or patta number"
        aria-label="Search saved copies"
        value={typed}
        maxLength={80}
        onChange={(e) => setTyped(e.target.value)}
      />
      {copies.isLoading ? (
        <p className="body-md muted" role="status" style={{ margin: 0 }}><Spinner size={12} /> Loading saved copies…</p>
      ) : copies.isError ? (
        <div className="card" role="alert" style={{ borderColor: 'var(--vermillion)', padding: '12px 14px', margin: 0 }}>
          <div className="row" style={{ gap: 12 }}>
            <span className="dot dot-vermillion" />
            <p className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{errorText(copies.error, 'Could not load saved copies.')}</p>
          </div>
        </div>
      ) : items.length === 0 ? (
        <p className="body-md muted" style={{ margin: 0 }}>
          {q ? 'No saved copy matches this search.' : 'No saved copies yet. Records your firm fetches will appear here.'}
        </p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl">
            <thead><tr><th>Record</th><th>Service</th><th>Fetched</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td style={{ whiteSpace: 'normal' }}>{c.label}</td>
                  <td>{landMeta(c.service).screenTitle}</td>
                  <td className="tabular">{fetchedOn(c.fetchedAt)}</td>
                  <td>
                    <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setOpenCopy(c)}>Open</button>
                      <button type="button" className="btn btn-ghost btn-sm" disabled={remove.isPending} onClick={() => onDelete(c)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {message ? <p className="body-sm" role="status" style={{ margin: 0, fontWeight: 600 }}>{message}</p> : null}
    </div>
  );
}
