import { Suspense, lazy, useEffect, useState } from 'react';
import { KvTable } from '@/components/ecourts/app/AppUi';
import { useCases } from '@/hooks/useCases';
import { useTitleReports } from '@/hooks/useTitleReports';
import { fetchLandPdf, fetchSavedLandPdf, useFileSavedLandCopy, useSaveLandResult, type LandResult, type LandService } from '@/hooks/useLandRecords';
import { triggerBlobDownload } from '@/lib/blob-download';
import { ZoomPane } from '@/components/ZoomPane';
import { Spinner, errorText } from './LandUi';

const PdfPages = lazy(() => import('@/components/PdfPages').then((m) => ({ default: m.PdfPages })));

// The result of a Land Records search, shown as the government's own document
// (the site's result page printed as-is, or the PDF it served) so it reads
// exactly like the original. The parsed text is only a fallback.
// Filing puts the PDF in the matter's documents and/or a title report's
// search trail (revenue search, with the document attached).
// The same panel opens a saved copy (from the firm's saved land records),
// stamped with the date it was fetched.

/** Where the PDF comes from: this live search, or a saved copy. */
export type LandResultSource = { sessionId: string } | { savedId: string; fetchedAt: string };

export const fetchedOn = (iso: string): string =>
  new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function LandResultPanel({ source, service, result, applicationId, onFollow, onSearchAgain, searchAgainLabel = 'New search' }: {
  source: LandResultSource;
  service: LandService;
  result: LandResult;
  applicationId?: string;
  onFollow?: (applicationId: string) => void;
  onSearchAgain: () => void;
  searchAgainLabel?: string;
}) {
  const cases = useCases();
  const reports = useTitleReports({ pageSize: 100 });
  const saveLive = useSaveLandResult();
  const saveCopy = useFileSavedLandCopy();
  const save = 'savedId' in source ? saveCopy : saveLive;
  const sourceKey = 'savedId' in source ? `saved:${source.savedId}` : `live:${source.sessionId}`;
  const loadPdf = (): Promise<{ blob: Blob; filename: string }> =>
    'savedId' in source ? fetchSavedLandPdf(source.savedId) : fetchLandPdf(source.sessionId);
  const [caseId, setCaseId] = useState('');
  const [reportId, setReportId] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [doc, setDoc] = useState<{ url: string; blob: Blob; filename: string } | null>(null);
  const [docFailed, setDocFailed] = useState(false);

  useEffect(() => {
    if (!result.hasPdf) return;
    let url: string | null = null;
    let cancelled = false;
    setDoc(null);
    setDocFailed(false);
    loadPdf().then(
      ({ blob, filename }) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setDoc({ url, blob, filename });
      },
      () => { if (!cancelled) setDocFailed(true); },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sourceKey identifies the source
  }, [sourceKey, result]);

  const download = async (): Promise<void> => {
    setDownloading(true);
    try {
      const { blob, filename } = doc ?? await loadPdf();
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setNote(errorText(err, 'The PDF is no longer available - search again.'));
    } finally {
      setDownloading(false);
    }
  };

  const file = (): void => {
    if (!caseId && !reportId) return;
    setNote(null);
    const target = { caseId: caseId || undefined, titleReportId: reportId || undefined };
    const done = {
      onSuccess: (r: { name: string }) => setNote(`Filed "${r.name}"${caseId ? ' in the matter\'s documents' : ''}${reportId ? `${caseId ? ' and' : ''} in the title report's searches` : ''}.`),
      onError: (err: unknown) => setNote(errorText(err, 'Could not file the record.')),
    };
    if ('savedId' in source) saveCopy.mutate({ id: source.savedId, ...target }, done);
    else saveLive.mutate({ sessionId: source.sessionId, ...target }, done);
  };

  const empty = result.fields.length === 0 && result.sections.length === 0;
  const parsed = (
    <>
      {result.fields.length > 0 ? <KvTable rows={result.fields.map((f) => [f.label, f.value] as const)} /> : null}
      {result.sections.map((s, i) => (
        <div key={i} className="col" style={{ gap: 6 }}>
          {s.heading ? (
            <div className="lr-section-bar">{s.heading}</div>
          ) : null}
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl">
              {s.headers.some(Boolean) ? (
                <thead><tr>{s.headers.map((h, j) => <th key={j}>{h}</th>)}</tr></thead>
              ) : null}
              <tbody>
                {s.rows.map((r, j) => (
                  <tr key={j}>{r.map((c, k) => <td key={k} style={{ whiteSpace: 'normal' }}>{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {empty ? <p className="body-md" style={{ margin: 0 }}>{result.text || 'Land Records returned no details.'}</p> : null}
    </>
  );
  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="card col lr-card" style={{ gap: 16, padding: 18 }}>
        {'savedId' in source ? (
          <p className="ct-notice" role="note" style={{ margin: 0, textAlign: 'center' }}>
            <b>Saved copy · fetched {fetchedOn(source.fetchedAt)}.</b> The record may have changed since - search again for the latest.
          </p>
        ) : <span className="ct-eyebrow" style={{ textAlign: 'center' }}>Land Records · fetched live</span>}
        <h2 className="lr-result-title">{result.title}</h2>
        {result.hasPdf ? (
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="btn" onClick={() => void download()} disabled={downloading}>
              {downloading ? 'Preparing…' : 'Download PDF'}
            </button>
          </div>
        ) : null}
        {!result.hasPdf || docFailed ? parsed : !doc ? (
          <p className="body-md muted" role="status" style={{ margin: 0, textAlign: 'center' }}><Spinner size={12} /> Loading the government document…</p>
        ) : (
          <Suspense fallback={<p className="body-md muted" style={{ margin: 0, textAlign: 'center' }}>Loading the government document…</p>}>
            <ZoomPane label={result.title}>
              <PdfPages url={doc.url} pageClassName="lr-doc-page" aria-label={result.title} fallback={parsed} />
            </ZoomPane>
          </Suspense>
        )}
      </div>

      <div className="card col lr-card" style={{ gap: 14, padding: 18 }}>
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          {result.hasPdf ? (
            <button type="button" className="btn" onClick={() => void download()} disabled={downloading}>
              {downloading ? 'Preparing…' : 'Download PDF'}
            </button>
          ) : null}
          {applicationId && onFollow && (service === 'app-status' || service === 'fline' || service === 'order-copy') ? (
            <button type="button" className="btn" onClick={() => onFollow(applicationId)}>Follow this application</button>
          ) : null}
          <button type="button" className="btn btn-ghost" onClick={onSearchAgain}>{searchAgainLabel}</button>
        </div>

        {result.hasPdf ? (
          <div className="col" style={{ gap: 10 }}>
            <h3 className="lr-card-title">File this record</h3>
            <span className="lr-note">Save the PDF to a matter&apos;s documents, a title report&apos;s revenue search, or both.</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
              <select className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)} aria-label="Matter">
                <option value="">Matter (documents)…</option>
                {(cases.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <select className="input" value={reportId} onChange={(e) => setReportId(e.target.value)} aria-label="Title report">
                <option value="">Title report (revenue search)…</option>
                {(reports.data?.items ?? []).map((r) => (
                  <option key={r.id} value={r.id}>{r.reportNumber} · {r.applicantName}</option>
                ))}
              </select>
            </div>
            <div>
              <button type="button" className="btn btn-primary" disabled={(!caseId && !reportId) || save.isPending} onClick={file}>
                {save.isPending ? <><Spinner size={12} /> Filing…</> : 'File'}
              </button>
            </div>
          </div>
        ) : null}
        {note ? <p className="body-sm" role="status" style={{ margin: 0, fontWeight: 600 }}>{note}</p> : null}
      </div>
    </div>
  );
}
