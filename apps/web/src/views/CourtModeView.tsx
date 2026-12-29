import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, Icon } from '@lexdraft/ui';
import { PageHeader } from '@/components/PageHeader';
import { Modal } from '@/components/Modal';
import { FileView } from '@/components/FileView';
import { CourtWrite, useCaseOutbox, write } from '@/components/court/CourtWrite';
import { DraftModal } from '@/components/court/DraftModal';
import { CaseAiRequests, SuggestedPaper } from '@/components/court/AiRequests';
import { useNet } from '@/lib/connectivity';
import { getStore, localDay, type CaseMeta } from '@/lib/court/store';
import { usePrep, runPrepare, prepApi } from '@/lib/court/auto-prepare';
import { groupBoard, readyLine, searchCases, type BoardCase } from '@/lib/court/board';
import { refreshMatterData } from '@/lib/refresh';
import {
  ALWAYS_KEEP_DOCS_KEY, KEPT_CASES_KEY, saveFileNow, saveOrderNow, toggleAlwaysKeepDoc, toggleKeepCase, type SavedCase,
} from '@/lib/court/prepare';

// court-mode-reader: what the advocate opens at the bench. Everything here reads
// from the phone, so it works with no signal (queries run offline on purpose).

const LOCAL = { networkMode: 'always' as const, staleTime: 0 };

function useSavedCases() {
  const last = usePrep((s) => s.last);
  return useQuery({
    queryKey: ['court', 'cases', last?.at],
    ...LOCAL,
    queryFn: async (): Promise<BoardCase[]> => {
      const store = await getStore();
      if (!store) return [];
      const [cases, metas] = await Promise.all([store.list<SavedCase>('case'), store.list<CaseMeta>('case-meta')]);
      const metaOf = new Map(metas.map((m) => [m.caseId, m.value]));
      return cases.map((r) => ({ id: r.caseId!, saved: r.value, meta: metaOf.get(r.caseId) ?? null }));
    },
  });
}

function useSetting(key: string) {
  return useQuery({
    queryKey: ['court', 'setting', key],
    ...LOCAL,
    queryFn: async () => ((await (await getStore())?.get<string[]>(key))?.value ?? []),
  });
}

function CaseCard({ c, day }: { c: BoardCase; day?: string }) {
  const h = day ? c.saved.hearings.find((x) => x.date === day) : undefined;
  const sub = [h?.time, c.saved.case.court, h?.purpose || c.saved.case.stage].filter(Boolean).join(' · ');
  return (
    <Link to={`/app/court/${c.id}`} className="card" style={{ display: 'block', padding: 14, textDecoration: 'none', color: 'inherit' }}>
      <div className="row" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
        <span className="body-md" style={{ fontWeight: 600 }}>{c.saved.case.title}</span>
        {c.saved.state === 'partial' && <span className="body-sm muted">Partly saved</span>}
      </div>
      {sub && <div className="body-sm muted" style={{ marginTop: 4 }}>{sub}</div>}
      {c.meta?.limitationDeadline && !day && <div className="body-sm" style={{ marginTop: 4 }}>Limitation: {c.meta.limitationDeadline}</div>}
    </Link>
  );
}

function Group({ title, cases, day, suggest }: { title: string; cases: BoardCase[]; day?: string; suggest?: boolean }) {
  if (!cases.length) return null;
  return (
    <section style={{ marginTop: 20 }}>
      <h2 className="eyebrow" style={{ marginBottom: 8 }}>{title} · {cases.length}</h2>
      <div className="col" style={{ gap: 8 }}>
        {cases.map((c) => (
          <div key={c.id}>
            <CaseCard c={c} day={day} />
            {suggest && <SuggestedPaper c={c.saved.case} hearing={c.saved.hearings.find((h) => h.date === day)} />}
          </div>
        ))}
      </div>
    </section>
  );
}

export function CourtBoardView() {
  const { data: cases = [], isLoading } = useSavedCases();
  const running = usePrep((s) => s.running);
  const last = usePrep((s) => s.last);
  const offline = useNet((s) => s.status === 'offline');
  const [q, setQ] = useState('');
  const today = localDay();
  const shown = useMemo(() => searchCases(cases, q), [cases, q]);
  const groups = useMemo(() => groupBoard(shown, today), [shown, today]);

  useEffect(() => { void runPrepare(); }, []); // fills in the status line; runs only if due

  return (
    <div className="col" style={{ gap: 12 }}>
      <PageHeader
        title="Court Mode"
        description={readyLine(cases.length, last?.at ?? null, running)}
        actions={
          <button type="button" className="btn btn-primary" disabled={offline || running} onClick={() => void runPrepare(true)}
            title={offline ? 'Needs internet' : undefined}>
            {running ? 'Saving…' : 'Get ready for court'}
          </button>
        }
      />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Link to="/app/court/acts" className="btn btn-sm"><Icon name="gavel" size={14} /> Bare acts</Link>
        <Link to="/app/limitation" className="btn btn-sm"><Icon name="limitation" size={14} /> Limitation & s.138</Link>
        <Link to="/app/calculators" className="btn btn-sm"><Icon name="calculator" size={14} /> Court fee & stamp duty</Link>
        <Link to="/app/formats" className="btn btn-sm"><Icon name="file" size={14} /> Formats</Link>
        {/* my-notes: notes not on a case yet (written here with no signal too). */}
        <Link to="/app/notes" className="btn btn-sm"><Icon name="edit" size={14} /> My notes</Link>
      </div>
      <label className="col" style={{ gap: 6, maxWidth: 480 }}>
        <span className="sr-only">Search saved cases</span>
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search party, case number, note or document" />
      </label>
      {!isLoading && cases.length === 0 && (
        <div style={{ marginTop: 24 }}>
          <EmptyState icon="gavel" title="Nothing saved yet"
            description={offline
              ? 'Cases save by themselves whenever DifAi is open with signal. Bare acts and calculators still work offline.'
              : 'Today’s and tomorrow’s hearings save by themselves. Tap “Get ready for court” to save them now.'} />
        </div>
      )}
      {cases.length > 0 && shown.length === 0 && <p className="body-md muted" style={{ marginTop: 20 }}>No saved case matches “{q}”.</p>}
      <Group title="Today" cases={groups.today} day={today} suggest />
      <Group title="Tomorrow" cases={groups.tomorrow} day={(() => { const d = new Date(); d.setDate(d.getDate() + 1); return localDay(d); })()} />
      <Group title="Limitation this week" cases={groups.limitation} />
      <Group title="Kept for court" cases={groups.kept} />
    </div>
  );
}

interface Viewing { name: string; kind: 'pdf' | 'image'; url: string }

function useBlobViewer() {
  const [viewing, setViewing] = useState<Viewing | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => { if (viewing) URL.revokeObjectURL(viewing.url); }, [viewing]);
  const open = async (blobId: string, name: string) => {
    const got = await (await getStore())?.getBlob(blobId);
    if (!got) { setError('This file is not on the phone any more. Open it when you have internet.'); return; }
    const kind = got.meta.mime.startsWith('image/') ? 'image' : 'pdf';
    setViewing({ name, kind, url: URL.createObjectURL(new Blob([got.bytes as BlobPart], { type: got.meta.mime })) });
  };
  return { viewing, error, open, close: () => { setViewing(null); setError(null); } };
}

export function CourtCaseView() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const offline = useNet((s) => s.status === 'offline');
  const { data: cases, isLoading } = useSavedCases();
  const kept = useSetting(KEPT_CASES_KEY);
  const always = useSetting(ALWAYS_KEEP_DOCS_KEY);
  const viewer = useBlobViewer();
  const [draft, setDraft] = useState<SavedCase['drafts'][number] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const c = cases?.find((x) => x.id === id);
  const outbox = useCaseOutbox(id);
  const doneWaiting = new Set((outbox.data ?? []).flatMap((i) => (i.op.kind === 'task-done' ? [i.op.taskId] : [])));

  // phase1: a note, task or photo saved here also shows on the case page,
  // Documents and the task list.
  const refresh = () => { refreshMatterData(qc); return qc.invalidateQueries({ queryKey: ['court'] }); };
  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setProblem(null);
    try { await fn(); await refresh(); } catch { setProblem('Could not save it. Try again when the signal is steady.'); } finally { setBusy(null); }
  };

  if (isLoading) return <div className="col" style={{ gap: 12 }}><p className="body-md muted">Opening…</p></div>;
  if (!c) {
    return (
      <div className="col" style={{ gap: 12 }}>
        <PageHeader title="Case not saved" back={{ to: '/app/court', label: 'Court Mode' }} />
        <p className="body-md">This case isn’t on the phone. Open it from Cases when you have internet.</p>
      </div>
    );
  }
  const s = c.saved;
  const isKept = kept.data?.includes(id) ?? false;
  const orders = [...s.orders].sort((a, b) => b.date.localeCompare(a.date));
  const store = () => getStore().then((st) => { if (!st) throw new Error('no store'); return st; });

  return (
    <div className="col" style={{ gap: 12 }}>
      <PageHeader
        title={s.case.title}
        description={[s.case.court, s.case.cnr, s.case.stage].filter(Boolean).join(' · ')}
        back={{ to: '/app/court', label: 'Court Mode' }}
        actions={
          <button type="button" className="btn" aria-pressed={isKept}
            onClick={() => void act('keep', async () => toggleKeepCase(await store(), id))}>
            <Icon name={isKept ? 'check' : 'flag'} size={14} /> {isKept ? 'Kept for court' : 'Keep for court'}
          </button>
        }
      />
      {problem && <p className="body-sm" role="alert">{problem}</p>}
      {s.state === 'partial' && <p className="body-sm muted">Partly saved: some items below couldn’t be saved.</p>}

      <CourtWrite caseId={id} caseTitle={s.case.title} court={s.case.court} hearings={s.hearings} />
      <CaseAiRequests caseId={id} savedCase={s.case} />

      <section className="card" style={{ padding: 16, marginTop: 12 }}>
        <h2 className="eyebrow">Case</h2>
        <dl className="col" style={{ gap: 4, margin: '8px 0 0' }}>
          {[['Client', s.case.client], ['Judge', s.case.judge], ['Next hearing', s.case.next], ['Stage', s.case.stage]].filter(([, v]) => v).map(([k, v]) => (
            <div key={k} className="row" style={{ gap: 8 }}><dt className="body-sm muted" style={{ minWidth: 110 }}>{k}</dt><dd className="body-sm" style={{ margin: 0 }}>{String(v)}</dd></div>
          ))}
        </dl>
        {s.hearings.length > 0 && (
          <ul className="body-sm" style={{ margin: '12px 0 0', paddingLeft: 18 }}>
            {s.hearings.map((h) => <li key={h.id}>{h.date} {h.time} · {h.court} · {h.purpose}{h.advocate ? ` · ${h.advocate}` : ''}</li>)}
          </ul>
        )}
      </section>

      <section className="card" style={{ padding: 16, marginTop: 12 }}>
        <h2 className="eyebrow">Orders</h2>
        {orders.length === 0 && <p className="body-sm muted">No eCourts orders saved{s.case.cnr ? '' : ' (no CNR on this case)'}.</p>}
        <ul className="col" style={{ gap: 6, margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
          {orders.map((o) => (
            <li key={o.order_id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <span className="body-sm">{o.date} · {o.order_details || 'Order'}</span>
              {o.blobId
                ? <button type="button" className="btn btn-sm" onClick={() => void viewer.open(o.blobId!, `Order ${o.date}`)}>Open</button>
                : <button type="button" className="btn btn-sm" disabled={offline || busy === o.order_id}
                    onClick={() => void act(o.order_id, async () => saveOrderNow(await store(), prepApi, id, o.order_id))}>
                    {offline ? 'Not saved' : busy === o.order_id ? 'Saving…' : 'Save this too'}
                  </button>}
            </li>
          ))}
        </ul>
      </section>

      <section className="card" style={{ padding: 16, marginTop: 12 }}>
        <h2 className="eyebrow">Documents</h2>
        {s.files.length === 0 && <p className="body-sm muted">No documents filed under this case.</p>}
        <ul className="col" style={{ gap: 6, margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
          {s.files.map((f) => {
            const pinned = always.data?.includes(f.id) ?? false;
            const why = f.state === 'too-big' ? 'Too large for the day’s limit' : f.state === 'wifi-only' ? 'Waiting for Wi-Fi' : f.state === 'failed' ? 'Could not save' : 'Not saved';
            return (
              <li key={f.id} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span className="body-sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{f.name}</span>
                <span className="row" style={{ gap: 6 }}>
                  <button type="button" className="btn btn-sm" aria-pressed={pinned} title="Always keep for court"
                    onClick={() => void act(`pin-${f.id}`, async () => toggleAlwaysKeepDoc(await store(), f.id))}>
                    {pinned ? 'Always kept' : 'Always keep'}
                  </button>
                  {f.state === 'saved'
                    ? <button type="button" className="btn btn-sm" onClick={() => void viewer.open(f.blobId, f.name)}>Open</button>
                    : <button type="button" className="btn btn-sm" disabled={offline || busy === f.id} title={why}
                        onClick={() => void act(f.id, async () => saveFileNow(await store(), prepApi, id, f.id))}>
                        {offline ? why : busy === f.id ? 'Saving…' : 'Save this too'}
                      </button>}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      {s.drafts.length > 0 && (
        <section className="card" style={{ padding: 16, marginTop: 12 }}>
          <h2 className="eyebrow">Drafts</h2>
          <ul className="col" style={{ gap: 6, margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
            {s.drafts.map((d) => (
              <li key={d.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
                <span className="body-sm">{d.title}</span>
                <button type="button" className="btn btn-sm" onClick={() => setDraft(d)}>Open</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(s.notes.length > 0 || s.tasks.length > 0 || s.limitations.length > 0) && (
        <section className="card" style={{ padding: 16, marginTop: 12 }}>
          <h2 className="eyebrow">Notes, tasks and limitation</h2>
          {s.limitations.map((l) => <p key={l.id} className="body-sm">Limitation: {l.filingType} by {l.deadline} ({l.forum})</p>)}
          {s.tasks.map((t) => (
            <div key={t.id} className="row" style={{ justifyContent: 'space-between', gap: 8 }}>
              <p className="body-sm" style={{ margin: 0 }}>Task: {t.title}{t.due ? ` · due ${t.due}` : ''}</p>
              {doneWaiting.has(t.id)
                ? <span className="body-sm muted">Done · waiting to send</span>
                : <button type="button" className="btn btn-sm" onClick={() => void write({ kind: 'task-done', caseId: id, taskId: t.id, title: t.title }).then(refresh)}>Done</button>}
            </div>
          ))}
          {s.notes.map((n) => <p key={n.id} className="body-sm" style={{ whiteSpace: 'pre-wrap' }}>{n.title ? `${n.title}: ` : ''}{n.body}</p>)}
        </section>
      )}

      <Modal open={!!viewer.viewing || !!viewer.error} onClose={viewer.close} title={viewer.viewing?.name ?? 'Document'} width={960}>
        {viewer.error && <p className="body-md">{viewer.error}</p>}
        {viewer.viewing && <FileView url={viewer.viewing.url} kind={viewer.viewing.kind} name={viewer.viewing.name} />}
      </Modal>
      <DraftModal draft={draft} onClose={() => setDraft(null)} caseId={id} onSaved={refresh} />
    </div>
  );
}
