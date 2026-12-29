import { useEffect, useState } from 'react';
import type { SalesMe, SalesStage, SalesTeamBoardColumn, SalesTeamLeadCard } from '@lexdraft/types';
import { Icon } from '@lexdraft/ui';
import { AddLeadSheet } from '../components/AddLeadSheet';
import { DealCard, Loading, LoadError } from '../components/bits';
import { isManager, stageLabel } from '../format';
import { useBoard, useLeadSearch, useSalesViewer } from '../queries';

/** Unassigned deals, all stages together (the managers' lane). */
export const flatten = (cols: SalesTeamBoardColumn[] | undefined): SalesTeamLeadCard[] => (cols ?? []).flatMap((c) => c.leads);

export function Board({ columns, me, stage, setStage }: {
  columns: SalesTeamBoardColumn[]; me: SalesMe | undefined; stage: SalesStage | null; setStage: (s: SalesStage) => void;
}) {
  const picked = columns.find((c) => c.stage === stage) ?? columns.find((c) => c.count > 0) ?? columns[0];
  return (
    <>
      {/* Phones: a stage picker and one list. */}
      <div className="sl-board-phone">
        <div className="sl-field" style={{ marginBottom: 10 }}>
          <label htmlFor="deal-stage">Stage</label>
          <select id="deal-stage" className="input" value={picked?.stage ?? ''} onChange={(e) => setStage(e.target.value as SalesStage)}>
            {columns.map((c) => <option key={c.stage} value={c.stage}>{stageLabel(me, c.stage)} ({c.count})</option>)}
          </select>
        </div>
        {picked && (picked.leads.length === 0 ? <div className="sl-card sl-empty">No deals at this stage.</div> : (
          <ul className="sl-list" aria-label={stageLabel(me, picked.stage)}>
            {picked.leads.map((l) => <DealCard key={l.id} lead={l} me={me} />)}
          </ul>
        ))}
        {picked && picked.count > picked.leads.length && <p className="body-xs">Showing {picked.leads.length} of {picked.count}. Search to find the rest.</p>}
      </div>
      {/* Wide screens: one column per stage (scrolls inside its own box). */}
      <div className="sl-board" role="list" aria-label="Deals by stage">
        {columns.map((c) => (
          <section key={c.stage} className="sl-col" role="listitem" aria-label={`${stageLabel(me, c.stage)}, ${c.count}`}>
            <h3><span>{stageLabel(me, c.stage)}</span><span>{c.count}</span></h3>
            {c.leads.length === 0 ? <div className="body-xs" style={{ padding: 6 }}>None</div> : (
              <ul className="sl-list">{c.leads.map((l) => <DealCard key={l.id} lead={l} me={me} />)}</ul>
            )}
          </section>
        ))}
      </div>
    </>
  );
}

export function DealsView() {
  const me = useSalesViewer();
  const manager = isManager(me?.role);
  const [assigned, setAssigned] = useState(manager ? 'all' : 'me');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [stage, setStage] = useState<SalesStage | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { if (!manager) setAssigned('me'); }, [manager]);

  const board = useBoard(assigned);
  const unassigned = useBoard('none', manager && assigned === 'all');
  const search = useLeadSearch(debounced);
  const showUnassigned = manager && assigned === 'all';
  const loose = showUnassigned ? flatten(unassigned.data) : [];

  return (
    <>
      <div className="sl-page-head">
        <h2>{manager ? (assigned === 'me' ? 'My deals' : 'Team deals') : 'My deals'}</h2>
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Add lead</button>
      </div>
      <div className="sl-filters">
        <div className="sl-field">
          <label htmlFor="deal-q" className="sr-only">Search deals</label>
          <input id="deal-q" className="input" type="search" placeholder="Search by name, city or number" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {manager && me && (
          <div className="sl-field">
            <label htmlFor="deal-who" className="sr-only">Whose deals</label>
            <select id="deal-who" className="input" value={assigned} onChange={(e) => setAssigned(e.target.value)} aria-label="Whose deals">
              <option value="all">Everyone</option>
              <option value="me">Mine</option>
              <option value="none">Unassigned</option>
              {me.team.filter((t) => t.id !== me.id).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {debounced.length >= 2 ? (
        <section aria-label="Search results">
          <h3 className="sl-section-title">Search</h3>
          {search.isPending ? <Loading what="Searching…" /> : search.isError ? <LoadError error={search.error} /> : search.data.leads.length === 0 ? (
            <div className="sl-card sl-empty">No deal matches “{debounced}”.</div>
          ) : (
            <ul className="sl-list">{search.data.leads.map((l) => <DealCard key={l.id} lead={l} me={me} />)}</ul>
          )}
        </section>
      ) : (
        <>
          {showUnassigned && loose.length > 0 && (
            <section aria-label="Unassigned">
              <h3 className="sl-section-title">Unassigned ({loose.length})</h3>
              <ul className="sl-list" style={{ marginBottom: 16 }}>{loose.map((l) => <DealCard key={l.id} lead={l} me={me} />)}</ul>
            </section>
          )}
          {board.isPending ? <Loading /> : board.isError ? <LoadError error={board.error} retry={() => void board.refetch()} /> : (
            <Board columns={board.data} me={me} stage={stage} setStage={setStage} />
          )}
        </>
      )}
      {adding && <AddLeadSheet me={me} onClose={() => setAdding(false)} />}
    </>
  );
}
