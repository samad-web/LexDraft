import { useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Skeleton } from '@lexdraft/ui';
import type { SalesBoardColumn, SalesLeadCard, SalesLeadInput, SalesMeta, SalesStage } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { LEAD_VIEWS, errorText, salesApi, salesKeys, useLeadSearch, useSalesMeta, useSalesMutation } from '../../sales-queries';
import { useBoardInternal } from './internal-queries';
import { accountLabel, money, planMove, sourceLabel, stageLabel } from '../../sales/describe';
import { channelLabel, followUpText, stagesInOrder } from '../../sales/leads';
import { SalesViewToggle, TempMark, pipelineOpensAsList, readPipelineView } from '../../sales/lead-bits';
import { SalesHeader } from '../../sales/SalesHeader';
import { LeadPanel } from './LeadPanel';
import { LostReasonModal } from './LostReasonModal';

export { LostReasonModal };

// =============================================================================
// Sales pipeline board (sales-pipeline.md): one column per stage, with the
// count and total monthly value of every lead in it. Drag a card, or pick a
// stage from the menu on the card (works on phones and from the keyboard).
// Lost asks for a reason. ?lead=<id> opens a lead (links in alert emails).
// =============================================================================

export function SalesBoardView() {
  const { search } = useLocation();
  // Phones (under 600 px) open the pipeline as the list, unless the Board was picked with the switch.
  const [asList] = useState(() => typeof window !== 'undefined' && pipelineOpensAsList(window.innerWidth, readPipelineView()));
  if (asList) return <Navigate to={`/admin/sales/leads${search}`} replace />;
  return <SalesBoard />;
}

function SalesBoard() {
  const [params, setParams] = useSearchParams();
  const leadId = params.get('lead');
  const openLead = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('lead', id); else next.delete('lead');
    setParams(next, { replace: !id });
  };
  const [mine, setMine] = useState(false);
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  // Internal / test leads are left out of the board (cards and counts) unless shown.
  const [showInternal, setShowInternal] = useState(false);
  const meta = useSalesMeta();
  const board = useBoardInternal(mine, showInternal);

  return (
    <div className="col stagger" style={{ gap: 20 }}>
      <SalesHeader
        title="Pipeline"
        intro="Every sign-up, demo booking and WhatsApp enquiry is a lead. Move a card to change its stage; sign-ups, demo bookings and payments move on their own."
        onOpenLead={openLead}
        actions={<>
          <SalesViewToggle current="board" />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>Add lead</button>
        </>}
      />

      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <input className="input" type="search" placeholder="Search name, phone, email, city or code" aria-label="Search leads"
          value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 360 }} />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Mine only
        </label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}
          title="Internal / test leads (DifAi's own, company addresses, test lists) are left out of the board and its counts">
          <input type="checkbox" checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} /> Show internal / test leads
        </label>
      </div>

      {q.trim().length >= 2 && <SearchResults q={q} meta={meta.data} onOpen={openLead} />}

      {board.isLoading || meta.isLoading ? (
        <div style={{ display: 'flex', gap: 12 }}>{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={280} height={320} />)}</div>
      ) : board.isError || meta.isError || !meta.data ? (
        <p className="body-sm" role="alert">Couldn’t load the pipeline. Refresh to try again.</p>
      ) : (
        <Board columns={board.data ?? []} meta={meta.data} mine={mine} onOpen={openLead} />
      )}

      {leadId && meta.data && <LeadPanel leadId={leadId} meta={meta.data} onClose={() => openLead(null)} />}
      {adding && meta.data && <AddLeadModal meta={meta.data} onClose={() => setAdding(false)} onCreated={(id) => { setAdding(false); openLead(id); }} />}
    </div>
  );
}

function SearchResults({ q, meta, onOpen }: { q: string; meta: SalesMeta | undefined; onOpen: (id: string) => void }) {
  const { data, isLoading } = useLeadSearch(q);
  return (
    <section className="card" style={{ padding: 12 }} aria-label="Search results">
      {isLoading ? <Skeleton height={40} /> : !data?.length ? <p className="muted body-sm">No lead matches “{q}”.</p> : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
          {data.map((l) => (
            <li key={l.id}>
              <button type="button" className="btn btn-ghost" style={{ width: '100%', justifyContent: 'flex-start', height: 'auto', padding: '6px 8px' }} onClick={() => onOpen(l.id)}>
                <strong>{l.name}</strong>&nbsp;<span className="muted">{[l.code, l.phone, l.city, stageLabel(meta, l.stage)].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The columns. Exported for tests. */
export function Board({ columns: initial, meta, mine, onOpen }: { columns: SalesBoardColumn[]; meta: SalesMeta; mine: boolean; onOpen: (id: string) => void }) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [columns, setColumns] = useState(initial);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<SalesStage | null>(null);
  const [losing, setLosing] = useState<SalesLeadCard | null>(null);
  const [status, setStatus] = useState('');
  // Take the server's version whenever a refetch brings a new one.
  useEffect(() => setColumns(initial), [initial]);

  const cards = columns.flatMap((c) => c.leads);
  function request(id: string | null, to: SalesStage) {
    const card = cards.find((l) => l.id === id);
    if (!card) return;
    const plan = planMove(card.stage, to);
    if (plan === 'ask-reason') setLosing(card);
    else if (plan === 'move') void move(card, to);
  }

  async function move(card: SalesLeadCard, to: SalesStage, lostReason?: string) {
    const v = card.value ?? 0;
    setColumns((cols) => cols.map((c) =>
      c.stage === card.stage ? { ...c, leads: c.leads.filter((l) => l.id !== card.id), count: c.count - 1, value: c.value - v }
        : c.stage === to ? { ...c, leads: [{ ...card, stage: to }, ...c.leads], count: c.count + 1, value: c.value + v } : c));
    try {
      await salesApi.moveStage(card.id, { stage: to, lostReason });
      setStatus(`${card.name} moved to ${stageLabel(meta, to)}`);
    } catch (err) {
      const text = errorText(err, 'Could not move the lead');
      setStatus(text);
      showToast({ type: 'vermillion', text });
    }
    // Confirms the move, or puts the card back after a failure.
    await Promise.all(LEAD_VIEWS.map((queryKey) => qc.invalidateQueries({ queryKey })));
    void qc.invalidateQueries({ queryKey: salesKeys.board(mine) });
  }

  return (
    <>
      <p role="status" className="body-sm" style={{ minHeight: 18, margin: 0 }}>{status}</p>
      <div className="sales-board">
        {columns.map((col) => (
          <section key={col.stage} aria-label={`${stageLabel(meta, col.stage)}, ${col.count} lead${col.count === 1 ? '' : 's'}`} className="sales-col"
            data-over={over === col.stage ? 'true' : 'false'}
            onDragOver={(e) => { e.preventDefault(); setOver(col.stage); }}
            onDragLeave={() => setOver((o) => (o === col.stage ? null : o))}
            onDrop={(e) => { e.preventDefault(); setOver(null); request(dragging, col.stage); setDragging(null); }}>
            <div className="sales-col-head">
              <h2>{stageLabel(meta, col.stage)}</h2>
              <span className="count">{col.count}</span>
            </div>
            <p className="muted" style={{ fontSize: 12, margin: '-4px 4px 10px' }}
              title="The monthly value typed on the leads: what they would pay, not revenue (revenue is on Billing).">
              {col.value ? stageValueText(col.stage, money(col.value)) : 'No value yet'}
            </p>
            {col.leads.length === 0 ? (
              <p className="sales-col-empty">{over === col.stage ? 'Drop here' : 'No leads here'}</p>
            ) : (
              <ul>
                {col.leads.map((l) => {
                  const due = followUpText(l.nextFollowUpAt);
                  return (
                    <li key={l.id} draggable onDragStart={() => setDragging(l.id)} onDragEnd={() => setDragging(null)}
                      className="card row-clickable sales-card" style={{ opacity: dragging === l.id ? 0.4 : 1 }}>
                      <button type="button" className="btn btn-ghost name" onClick={() => onOpen(l.id)}>{l.name}</button>
                      {l.internal && <span className="badge badge-vermillion acc-badge-xs" style={{ alignSelf: 'flex-start', fontSize: 10 }} title="Internal / test lead: left out of the dashboard numbers">Internal</span>}
                      <div className="meta">{[l.code, l.city, l.accountType ? accountLabel(l.accountType) : null].filter(Boolean).join(' · ')}</div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <TempMark t={l.temperature} />
                        <span className="badge">{l.channel ? channelLabel(meta, l.channel) : sourceLabel(l.source)}</span>
                        {l.value ? <span className="badge">{money(l.value)}</span> : null}
                      </div>
                      {due && <div className={due.startsWith('Overdue') ? 'sales-next' : 'meta'} data-next={due.startsWith('Overdue') ? 'overdue' : undefined} style={{ alignSelf: 'flex-start' }}>Follow-up: {due}</div>}
                      <select className="input" aria-label={`Move ${l.name} to`} value={l.stage}
                        onChange={(e) => request(l.id, e.target.value as SalesStage)} style={{ width: '100%', fontSize: 12, minHeight: 32 }}>
                        {stagesInOrder(meta).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                      </select>
                    </li>
                  );
                })}
              </ul>
            )}
            {col.count > col.leads.length && <p className="muted" style={{ fontSize: 12, margin: '8px 4px 0' }}>Showing the top {col.leads.length} of {col.count}. Use the list to see all.</p>}
          </section>
        ))}
      </div>
      {losing && <LostReasonModal name={losing.name} onCancel={() => setLosing(null)} onConfirm={(reason) => { const c = losing; setLosing(null); void move(c, 'LOST', reason); }} />}
    </>
  );
}

export function AddLeadModal({ meta, onClose, onCreated }: { meta: SalesMeta; onClose: () => void; onCreated: (id: string) => void }) {
  const [f, setF] = useState<SalesLeadInput>({ name: '', phone: '', email: '', city: '', source: 'MANUAL', temperature: 'COLD', accountType: null, note: '' });
  const create = useSalesMutation((b: SalesLeadInput) => salesApi.createLead(b), LEAD_VIEWS);
  const set = <K extends keyof SalesLeadInput>(k: K, v: SalesLeadInput[K]) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal open onClose={onClose} title="Add a lead" width={520}
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ ...f, email: f.email || null, city: f.city || null, note: f.note || null }, { onSuccess: (lead) => onCreated(lead.id) });
      }}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending || f.name.trim().length < 2 || f.phone.trim().length < 8}>
          {create.isPending ? 'Adding…' : 'Add lead'}
        </button>
      </>}>
      <div className="col" style={{ gap: 12 }}>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>Name<input className="input" required value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>WhatsApp number<input className="input" required inputMode="tel" placeholder="98765 43210" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <div className="grid-2">
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Email<input className="input" type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
          <label className="col" style={{ gap: 4, fontSize: 13 }}>City<input className="input" value={f.city ?? ''} onChange={(e) => set('city', e.target.value)} /></label>
        </div>
        <div className="grid-2">
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Where from
            <select className="input" value={f.source} onChange={(e) => set('source', e.target.value as SalesLeadInput['source'])}>
              {meta.sources.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
            </select>
          </label>
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Who they are
            <select className="input" value={f.accountType ?? ''} onChange={(e) => set('accountType', (e.target.value || null) as SalesLeadInput['accountType'])}>
              <option value="">Not sure yet</option>
              {meta.accountTypes.map((a) => <option key={a} value={a}>{accountLabel(a)}</option>)}
            </select>
          </label>
        </div>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>Note<textarea className="input" rows={2} value={f.note ?? ''} onChange={(e) => set('note', e.target.value)} /></label>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>Adding a lead runs the “New lead created” automations and flows that are switched on.</p>
        {create.isError && <p role="alert" className="body-sm">{errorText(create.error, 'Couldn’t add the lead')}</p>}
      </div>
    </Modal>
  );
}

/** Lead values are hopes, not money: "₹1,398 a month lost potential value". */
export function stageValueText(stage: string, amount: string): string {
  if (stage === 'LOST') return `${amount} a month lost potential value`;
  if (stage === 'WON') return `${amount} a month in lead values`;
  return `${amount} a month expected value`;
}
