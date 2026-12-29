import { useMemo, useState, type CSSProperties } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { ACTS, loadAct, loadSanhitaMap, oldToNew, searchSections, type ActId, type OldAct, type Section } from '@/lib/court/acts';

// court-mode-reference: quote a section or check old → new numbering at the
// bench, with no signal. Text ships with the app, so it always works offline.

const LOCAL = { networkMode: 'always' as const, staleTime: Infinity };
const SHOW_MAX = 60;

function SectionText({ act, s, onBack }: { act: string; s: Section; onBack: () => void }) {
  return (
    <article className="card" style={{ padding: 16 }}>
      <button type="button" className="btn btn-sm" onClick={onBack}>← All sections</button>
      <h2 className="heading-md" style={{ margin: '12px 0 4px' }}>{act} {s.n}. {s.heading}</h2>
      {s.chapter && <p className="body-sm muted" style={{ margin: 0 }}>Chapter {s.chapter}</p>}
      <p className="body-md" style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{s.text}</p>
    </article>
  );
}

/** A section row: long headings wrap onto more lines instead of running off a phone screen. */
const BARE_ROW: CSSProperties = {
  width: '100%', justifyContent: 'flex-start', alignItems: 'flex-start', textAlign: 'left',
  height: 'auto', minHeight: 44, padding: '10px 12px', whiteSpace: 'normal', lineHeight: 1.35,
};

export function BareActsView() {
  const [tab, setTab] = useState<'acts' | 'old'>('acts');
  const [actId, setActId] = useState<ActId>('BNS');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Section | null>(null);
  const [oldAct, setOldAct] = useState<OldAct>('IPC');
  const [oldNum, setOldNum] = useState('');

  const act = useQuery({ queryKey: ['court', 'act', actId], ...LOCAL, queryFn: () => loadAct(actId) });
  const needMap = tab === 'old';
  const mapping = useQuery({
    queryKey: ['court', 'old-map'],
    ...LOCAL,
    enabled: needMap,
    queryFn: async () => {
      const [bns, bnss, bsa, map] = await Promise.all([loadAct('BNS'), loadAct('BNSS'), loadAct('BSA'), loadSanhitaMap()]);
      return { acts: { BNS: bns, BNSS: bnss, BSA: bsa }, map };
    },
  });
  const results = useMemo(() => searchSections(act.data?.sections ?? [], q), [act.data, q]);
  const found = useMemo(
    () => (mapping.data && oldNum.trim() ? oldToNew(mapping.data.acts, mapping.data.map, oldAct, oldNum) : []),
    [mapping.data, oldAct, oldNum],
  );
  const short = ACTS.find((a) => a.id === actId)?.id === 'MEDIATION' ? 'Mediation Act' : actId;

  const openNew = async (newAct: ActId, section: string) => {
    const data = await loadAct(newAct);
    const s = data.sections.find((x) => String(x.n) === section.split('(')[0]);
    setActId(newAct);
    setTab('acts');
    setOpen(s ?? null);
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      <PageHeader title="Bare acts" description="BNS, BNSS, BSA and the Mediation Act. Works with no signal." back={{ to: '/app/court', label: 'Court Mode' }} />
      <div className="row" role="tablist" style={{ gap: 8 }}>
        <button type="button" role="tab" aria-selected={tab === 'acts'} className={`btn btn-sm${tab === 'acts' ? ' btn-primary' : ''}`} onClick={() => setTab('acts')}>Sections</button>
        <button type="button" role="tab" aria-selected={tab === 'old'} className={`btn btn-sm${tab === 'old' ? ' btn-primary' : ''}`} onClick={() => setTab('old')}>Old → new number</button>
      </div>

      {tab === 'acts' && !open && (
        <>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {ACTS.map((a) => (
              <button key={a.id} type="button" aria-pressed={actId === a.id} className={`btn btn-sm${actId === a.id ? ' btn-primary' : ''}`}
                onClick={() => { setActId(a.id); setOpen(null); }} title={a.label}>
                {a.id === 'MEDIATION' ? 'Mediation' : a.id}
              </button>
            ))}
          </div>
          <label className="col" style={{ gap: 6, maxWidth: 480 }}>
            <span className="sr-only">Search {short}</span>
            <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Section number or words, e.g. 103 or cheating`} />
          </label>
          {act.isError && <p className="body-sm" role="alert">Couldn’t open this Act on this phone. Open DifAi once with internet.</p>}
          <ul className="col" style={{ gap: 4, padding: 0, margin: 0, listStyle: 'none' }}>
            {results.slice(0, SHOW_MAX).map((s) => (
              <li key={String(s.n)}>
                <button type="button" className="btn" style={BARE_ROW} onClick={() => setOpen(s)}>
                  <span className="mono tabular" style={{ minWidth: 48, flexShrink: 0 }}>{s.n}</span> <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{s.heading}</span>
                </button>
              </li>
            ))}
          </ul>
          {results.length > SHOW_MAX && <p className="body-sm muted">Showing {SHOW_MAX} of {results.length}. Search to narrow down.</p>}
          {act.data && results.length === 0 && <p className="body-sm muted">No section matches “{q}”.</p>}
        </>
      )}
      {tab === 'acts' && open && <SectionText act={short} s={open} onBack={() => setOpen(null)} />}

      {tab === 'old' && (
        <>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {(['IPC', 'CrPC', 'IEA'] as const).map((a) => (
              <button key={a} type="button" aria-pressed={oldAct === a} className={`btn btn-sm${oldAct === a ? ' btn-primary' : ''}`} onClick={() => setOldAct(a)}>{a}</button>
            ))}
            <label className="row" style={{ gap: 6 }}>
              <span className="body-sm">Section</span>
              <input className="input" inputMode="text" value={oldNum} onChange={(e) => setOldNum(e.target.value)} placeholder="e.g. 420" style={{ width: 120 }} />
            </label>
          </div>
          {oldNum.trim() && mapping.data && found.length === 0 && <p className="body-sm muted">No new section found for {oldAct} {oldNum}.</p>}
          <ul className="col" style={{ gap: 6, padding: 0, margin: 0, listStyle: 'none' }}>
            {found.map((r) => (
              <li key={`${r.newAct}${r.newSection}`} className="card" style={{ padding: 12 }}>
                <div className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span className="body-md">{r.oldAct} {r.oldSection} → <strong>{r.newAct} {r.newSection}</strong> · {r.heading}</span>
                  <button type="button" className="btn btn-sm" onClick={() => void openNew(r.newAct, r.newSection)}>Read section</button>
                </div>
                {r.note && <p className="body-sm muted" style={{ margin: '6px 0 0' }}>{r.note}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
