import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, Skeleton } from '@lexdraft/ui';
import type { SalesLeadListQuery, SalesLeadRow, SalesLeadSort, SalesMeta } from '@lexdraft/types';
import { errorText, useLeadList, useSalesMeta } from '../../sales-queries';
import { accountLabel, money, sourceLabel, stageLabel, tempLabel } from '../../sales/describe';
import { fmtAdminDate } from '../../dates';
import { channelLabel, followUpText, stagesInOrder } from '../../sales/leads';
import { NextMark, SalesViewToggle, StageBar, TempMark } from '../../sales/lead-bits';
import { SalesHeader } from '../../sales/SalesHeader';
import { LeadPanel } from './LeadPanel';
import { AddLeadModal } from './SalesBoardView';

// =============================================================================
// Leads list (sales-pipeline.md, "Leads list"): every lead in one table, what
// to do next first (overdue follow-ups, due today, hot, new, then the rest).
// Filters live in the address, so a filtered list can be shared or bookmarked.
// On phones the table becomes cards (.tbl). ?lead=<id> opens the lead.
// =============================================================================

const FILTER_KEYS = ['q', 'stage', 'source', 'channel', 'temperature', 'assigned', 'followUp', 'optIn', 'contact', 'internal', 'sort', 'page'] as const;
const SORTS: Array<{ key: SalesLeadSort; label: string }> = [
  { key: 'next', label: 'What to do next' }, { key: 'newest', label: 'Newest first' }, { key: 'oldest', label: 'Oldest first' },
  { key: 'followup', label: 'Follow-up date' }, { key: 'name', label: 'Name' }, { key: 'value', label: 'Monthly value' },
];

export default function SalesLeadsView() {
  const [params, setParams] = useSearchParams();
  const meta = useSalesMeta();
  const [adding, setAdding] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const leadId = params.get('lead');

  const query = useMemo<SalesLeadListQuery>(() => {
    const q: Record<string, string | number> = {};
    for (const k of FILTER_KEYS) { const v = params.get(k); if (v) q[k] = k === 'page' ? Number(v) || 1 : v; }
    return q as SalesLeadListQuery;
  }, [params]);
  const list = useLeadList(query);

  const set = (patch: Partial<Record<(typeof FILTER_KEYS)[number] | 'lead', string | null>>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    if (!('page' in patch) && !('lead' in patch)) next.delete('page');
    // Opening a lead adds a history entry (Back closes it); everything else replaces.
    setParams(next, { replace: 'lead' in patch ? !patch.lead : true });
  };
  const openLead = (id: string | null) => set({ lead: id });
  const active = FILTER_KEYS.filter((k) => k !== 'sort' && k !== 'page' && k !== 'internal' && params.get(k)).length;
  const hidden = list.data?.hiddenInternal ?? 0;
  const data = list.data;

  return (
    <div className="col" style={{ gap: 16 }}>
      <SalesHeader
        title="Leads"
        intro="Every lead in one list, with what to do next at the top: overdue follow-ups, then follow-ups due today, hot leads, and new leads nobody has contacted."
        onOpenLead={openLead}
        actions={<>
          <SalesViewToggle current="list" />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)} disabled={!meta.data}>Add lead</button>
        </>}
      />

      <div className="sales-chips" role="group" aria-label="Quick filters">
        <button type="button" className={`chip${!active ? ' active' : ''}`} onClick={() => setParams(new URLSearchParams(), { replace: true })}>All open</button>
        <button type="button" className={`chip${query.followUp === 'overdue' ? ' active' : ''}`} onClick={() => set({ followUp: query.followUp === 'overdue' ? null : 'overdue' })}>
          Overdue <strong>{data?.counts.overdue ?? '·'}</strong>
        </button>
        <button type="button" className={`chip${query.followUp === 'today' ? ' active' : ''}`} title="Follow-ups due later today (India time), not overdue yet. Overdue + Due today = the Overview's Follow-ups due" onClick={() => set({ followUp: query.followUp === 'today' ? null : 'today' })}>
          Due today <strong>{data?.counts.today ?? '·'}</strong>
        </button>
        <button type="button" className={`chip${query.temperature === 'HOT' ? ' active' : ''}`} onClick={() => set({ temperature: query.temperature === 'HOT' ? null : 'HOT' })}>Hot</button>
        <button type="button" className={`chip${query.stage === 'NEW' ? ' active' : ''}`} onClick={() => set({ stage: query.stage === 'NEW' ? null : 'NEW' })}>New</button>
        <button type="button" className={`chip${query.assigned === 'me' ? ' active' : ''}`} onClick={() => set({ assigned: query.assigned === 'me' ? null : 'me' })}>Mine</button>
        <button type="button" className={`chip${query.contact === 'none' ? ' active' : ''}`}
          title="Open leads (any stage before Paid) that came in over 24 hours ago and that no person at DifAi has contacted: no call that got through or message by a person, and no person moved them to Contacted or later or changed their demo booking to contacted, done or won. Automatic stage moves do not count."
          aria-pressed={query.contact === 'none'} onClick={() => set({ contact: query.contact === 'none' ? null : 'none' })}>
          {query.contact === 'none' ? <>Nobody has contacted them (open, over 24 h) <span aria-hidden>×</span></> : 'Nobody has contacted them'}
        </button>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" type="search" placeholder="Search name, phone, email, city or code" aria-label="Search leads"
          defaultValue={query.q ?? ''} key={query.q ?? ''} style={{ flex: '1 1 240px', maxWidth: 420 }}
          onKeyDown={(e) => { if (e.key === 'Enter') set({ q: (e.target as HTMLInputElement).value.trim() || null }); }}
          onBlur={(e) => { if ((e.target.value.trim() || undefined) !== query.q) set({ q: e.target.value.trim() || null }); }} />
        <button type="button" className="btn btn-sm" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}>
          Filters{active ? ` (${active})` : ''}
        </button>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <span className="muted">Sort</span>
          <select className="input" value={query.sort ?? 'next'} onChange={(e) => set({ sort: e.target.value === 'next' ? null : e.target.value })} style={{ width: 'auto' }}>
            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {showFilters && meta.data && <Filters meta={meta.data} query={query} set={set} onClear={() => setParams(new URLSearchParams(), { replace: true })} />}

      {list.isLoading || meta.isLoading ? (
        <div className="col">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={52} />)}</div>
      ) : list.isError || !data || !meta.data ? (
        <p className="body-sm" role="alert">{errorText(list.error, 'Couldn’t load the leads. Refresh to try again.')}</p>
      ) : data.total === 0 ? (
        <div className="card">{hidden > 0 && <p className="muted" style={{ fontSize: 12, margin: '12px 16px 0' }}><InternalToggle hidden={hidden} shown={false} onChange={(on) => set({ internal: on ? 'show' : null })} /></p>}<EmptyState icon="leads" title={active ? 'No lead matches these filters' : 'No leads yet'}
          description={active ? 'Try fewer filters.' : 'Sign-ups, demo bookings and WhatsApp enquiries appear here on their own. You can also add one by hand.'}
          action={active ? <button type="button" className="btn btn-sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>Clear filters</button> : undefined} /></div>
      ) : (
        <>
          <p className="muted" role="status" style={{ fontSize: 12, margin: 0 }}>
            {data.total} lead{data.total === 1 ? '' : 's'}{data.total > data.pageSize ? ` · page ${data.page} of ${Math.ceil(data.total / data.pageSize)}` : ''}
            <InternalToggle hidden={hidden} shown={query.internal === 'show'} onChange={(on) => set({ internal: on ? 'show' : null })} />
          </p>
          <LeadTable rows={data.leads} meta={meta.data} onOpen={openLead} />
          {data.total > data.pageSize && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button type="button" className="btn btn-sm" disabled={data.page <= 1} onClick={() => set({ page: String(data.page - 1) })}>Previous</button>
              <button type="button" className="btn btn-sm" disabled={data.page * data.pageSize >= data.total} onClick={() => set({ page: String(data.page + 1) })}>Next</button>
            </div>
          )}
        </>
      )}

      {leadId && meta.data && <LeadPanel leadId={leadId} meta={meta.data} onClose={() => openLead(null)} />}
      {adding && meta.data && <AddLeadModal meta={meta.data} onClose={() => setAdding(false)} onCreated={(id) => { setAdding(false); openLead(id); }} />}
    </div>
  );
}

/** " · 3 internal / test leads hidden · Show" / " · internal / test leads shown · Hide". */
export function InternalToggle({ hidden, shown, onChange }: { hidden: number; shown: boolean; onChange: (show: boolean) => void }) {
  if (!shown && hidden === 0) return null;
  const link = { background: 'none', border: 0, padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' } as const;
  return shown ? (
    <> · internal / test leads shown <button type="button" className="sales-link-btn" style={link} onClick={() => onChange(false)}>Hide them</button></>
  ) : (
    <> · {hidden} internal / test lead{hidden === 1 ? '' : 's'} hidden <button type="button" className="sales-link-btn" style={link} onClick={() => onChange(true)}>Show</button></>
  );
}

function Filters({ meta, query, set, onClear }: {
  meta: SalesMeta; query: SalesLeadListQuery;
  set: (p: Record<string, string | null>) => void; onClear: () => void;
}) {
  const sel = (key: keyof SalesLeadListQuery, label: string, options: Array<{ value: string; label: string }>, any = 'Any') => (
    <label>{label}
      <select className="input" value={String(query[key] ?? '')} onChange={(e) => set({ [key]: e.target.value || null })}>
        <option value="">{any}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
  return (
    <section className="card" style={{ padding: 14 }} aria-label="Filters">
      <div className="sales-filters">
        {sel('stage', 'Stage', [{ value: 'all', label: 'Every stage, also closed' }, ...stagesInOrder(meta).map((s) => ({ value: s.key, label: s.label }))], 'All open stages')}
        {sel('source', 'Lead source', meta.sources.map((s) => ({ value: s, label: sourceLabel(s) })))}
        {sel('channel', 'Came from', [...(meta.channels ?? []).map((c) => ({ value: c.key, label: c.label })), { value: 'unknown', label: 'Not recorded' }])}
        {sel('temperature', 'Temperature', meta.temperatures.map((t) => ({ value: t, label: tempLabel(t) })))}
        {sel('assigned', 'Assigned to', [{ value: 'me', label: 'Me' }, { value: 'none', label: 'Nobody' }, ...meta.team.map((m) => ({ value: m.id, label: m.name }))], 'Anyone')}
        {sel('followUp', 'Follow-up', [{ value: 'due', label: 'Due or overdue' }, { value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Due today' }, { value: 'none', label: 'None planned' }])}
        {sel('optIn', 'WhatsApp messages', [{ value: 'yes', label: 'Allowed' }, { value: 'no', label: 'Said STOP' }])}
      </div>
      <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 8 }} onClick={onClear}>Clear filters</button>
    </section>
  );
}

/** The table; on phones each row becomes a card (.tbl). Exported for tests. */
export function LeadTable({ rows, meta, onOpen }: { rows: SalesLeadRow[]; meta: SalesMeta; onOpen: (id: string) => void }) {
  const who = (id: string | null) => (id ? meta.team.find((m) => m.id === id)?.name ?? 'Someone' : 'Nobody');
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      {/* Seven columns that fit a 1280 px screen: temperature sits under the
          stage, long "came from" names wrap (admin UX review 2026-12-29). */}
      <table className="tbl sales-leads-tbl" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Lead</th><th>Next</th><th>Stage</th><th>Came from</th><th>Assigned</th><th className="num">Value</th><th>Added</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((l) => (
            <tr key={l.id} className="row-clickable" style={{ cursor: 'pointer' }} onClick={() => onOpen(l.id)}>
              <td>
                <button type="button" className="btn btn-ghost sales-lead-name" onClick={(e) => { e.stopPropagation(); onOpen(l.id); }}
                  style={{ padding: 0, height: 'auto', minHeight: 0, fontWeight: 600, fontSize: 14, textAlign: 'left', justifyContent: 'flex-start' }}>{l.name}</button>
                {l.internal && (
                  <span className="badge badge-vermillion acc-badge-xs" style={{ marginLeft: 8, fontSize: 10 }}
                    title="Internal / test lead: left out of the dashboard numbers">Internal</span>
                )}
                <div className="muted" style={{ fontSize: 12 }}>
                  {[l.code, l.city, l.accountType ? accountLabel(l.accountType) : null].filter(Boolean).join(' · ')}
                  {!l.messageOptIn ? ' · said STOP' : ''}
                </div>
              </td>
              <td>
                <div className="col" style={{ gap: 3, alignItems: 'flex-start' }}>
                  <NextMark next={l.next} />
                  {l.nextFollowUpAt && <span style={{ fontSize: 12 }}>{followUpText(l.nextFollowUpAt)}</span>}
                  {!l.nextFollowUpAt && l.next === 'later' && <span className="muted" style={{ fontSize: 12 }}>No follow-up set</span>}
                </div>
              </td>
              <td>
                <div className="col" style={{ gap: 6, alignItems: 'flex-start' }}>
                  <StageBar stage={l.stage} label={stageLabel(meta, l.stage)} />
                  {l.stageSetAutomatically && <span className="muted" style={{ fontSize: 11.5 }}>Stage set automatically: no contact by a person yet</span>}
                  <TempMark t={l.temperature} />
                </div>
              </td>
              <td className="sales-leads-from">
                {/* One wrapper, so a phone card shows "came from" and the lead type as two lines. */}
                <div className="sales-leads-from-cell">
                  <div style={{ fontSize: 13 }}>{channelLabel(meta, l.channel)}</div>
                  <div className="muted" style={{ fontSize: 11.5 }}>{sourceLabel(l.source)}</div>
                </div>
              </td>
              <td style={{ fontSize: 13 }}>{who(l.assignedToId)}</td>
              <td className="num" style={{ fontSize: 13 }}>{l.value ? `${money(l.value)}/mo` : '-'}</td>
              <td style={{ fontSize: 13 }}>{fmtAdminDate(l.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
