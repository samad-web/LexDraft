import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Skeleton } from '@lexdraft/ui';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { DemoCalendarPanel } from './DemoCalendarPanel';
import { fmtAdminDateTime } from '../dates';
import { DEMO_INTERNAL_REASON } from './sales/internal-queries';

// =============================================================================
// Demo requests (api: demo-requests.service): the old "Get a demo" form,
// and since 2026-12-27 bookings made on DifAi's own booking page (type
// 'schedule', with the time and Meet link). The panel above connects that
// page to Google Calendar. Sales moves each request along: new -> contacted ->
// demoed -> won | lost.
// =============================================================================

type DemoStatus = 'new' | 'contacted' | 'demoed' | 'missed' | 'won' | 'lost';

export interface DemoRequestRow {
  id: string;
  submittedAt: string;
  name: string;
  email: string;
  firmName: string | null;
  phone: string | null;
  preferredTime: string | null;
  message: string | null;
  demoType: 'contact' | 'schedule';
  status: DemoStatus;
  scheduledAt?: string | null;
  city?: string | null;
  practiceSize?: string | null;
  isAdvocate?: boolean | null;
  phoneVerified?: boolean;
  meetUrl?: string | null;
  /** Internal / test booking (marked by hand, a company / test address): left out of every admin number. */
  internal?: boolean;
  internalMarked?: boolean;
  internalReason?: string | null;
  /** Review round 5 (API lib/demo-action, the Overview "Demos needing action" rule): the booked time
   *  passed over an hour ago with no outcome, or no time booked and still new after 24 hours. */
  needsAction?: 'time_passed' | 'not_scheduled' | null;
}

/** The badge words for a row that needs action (same words as the Overview to-do card). */
export const DEMO_ACTION_LABEL: Record<'time_passed' | 'not_scheduled', string> = {
  time_passed: 'Time passed: mark the outcome',
  not_scheduled: 'Not scheduled yet',
};

/** `?action=1` (the Overview card's "See all"): only the rows that need action. */
export function needsActionRows<T extends Pick<DemoRequestRow, 'needsAction'>>(rows: T[], only: boolean): T[] {
  return only ? rows.filter((r) => !!r.needsAction) : rows;
}

/** Rows to show: real bookings, plus internal / test ones when `showInternal`. Counts on the page use the same rows. */
export function visibleDemos<T extends Pick<DemoRequestRow, 'internal'>>(rows: T[], showInternal: boolean): { rows: T[]; hidden: number } {
  const hidden = rows.filter((r) => r.internal).length;
  return showInternal ? { rows, hidden: 0 } : { rows: rows.filter((r) => !r.internal), hidden };
}

/** "Already left out automatically: a company email address (…)" for a booking internal by the rule, else null. */
export function demoInternalNote(r: Pick<DemoRequestRow, 'internal' | 'internalMarked' | 'internalReason'>): string | null {
  if (!r.internal || r.internalMarked) return null;
  return `Already left out automatically: ${r.internalReason ? DEMO_INTERNAL_REASON[r.internalReason] ?? 'internal by the rule' : 'internal by the rule'}.`;
}

const STATUS_LABEL: Record<DemoStatus, string> = {
  new: 'New', contacted: 'Contacted', demoed: 'Demo done', missed: 'Missed the call', won: 'Won', lost: 'Lost',
};
const TYPE_LABEL: Record<DemoRequestRow['demoType'], string> = {
  contact: 'Call back', schedule: 'Booked a demo',
};
const KEY = ['admin', 'demo-requests'];

/** "Call booked for" cell: the booked time (IST), else the time they asked for. */
export function bookedFor(r: Pick<DemoRequestRow, 'scheduledAt' | 'preferredTime'>): { main: string; sub: string | null } {
  if (r.scheduledAt) return { main: fmtAdminDateTime(r.scheduledAt), sub: null };
  if (r.preferredTime) return { main: 'Not booked', sub: `Asked for: ${r.preferredTime}` };
  return { main: 'Not booked', sub: null };
}

/** What kind of request, for under the booked time. */
export function requestKind(r: Pick<DemoRequestRow, 'demoType'>): string {
  return TYPE_LABEL[r.demoType];
}

/** wa.me link for an E.164 number (+91…). */
export function whatsAppLink(phone: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}`;
}

export function DemoRequestsView() {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const { data, isLoading, isError } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ items: DemoRequestRow[] }>('/admin/demo-requests'),
  });
  const setStatus = useMutation({
    mutationFn: (b: { id: string; status: DemoStatus }) =>
      api.patch<DemoRequestRow>(`/admin/demo-requests/${b.id}`, { status: b.status }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: KEY }),
      qc.invalidateQueries({ queryKey: ['admin', 'command-center'] }),
    ]),
    onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t change the status' }),
  });
  const setInternal = useMutation({
    mutationFn: (b: { id: string; internal: boolean }) =>
      api.patch<DemoRequestRow>(`/admin/demo-requests/${b.id}/internal`, { internal: b.internal }),
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: KEY }),
      qc.invalidateQueries({ queryKey: ['admin', 'command-center'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'analytics'] }),
      qc.invalidateQueries({ queryKey: ['admin', 'sales'] }),
    ]),
    onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t change the internal mark' }),
  });
  const [showInternal, setShowInternal] = useState(false);
  const [params, setParams] = useSearchParams();
  const onlyAction = params.get('action') === '1';
  const all = data?.items ?? [];
  const { rows: visible, hidden } = visibleDemos(all, showInternal);
  const actionCount = visible.filter((r) => !!r.needsAction).length;
  const items = needsActionRows(visible, onlyAction);
  const toggleAction = () => {
    const next = new URLSearchParams(params);
    if (onlyAction) next.delete('action'); else next.set('action', '1');
    setParams(next, { replace: true });
  };
  const DEMO_LIST_CAP = 200;
  const fresh = items.filter((r) => r.status === 'new').length;

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Clients · Demo requests</div>
        <h1 className="display-md">Demo requests</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 680, lineHeight: 1.55 }}>
          Bookings made on DifAi’s own booking page and the old form’s call-back requests, newest first.
          The booking hours are at the bottom of the page.
          {!isLoading && !isError && <> {fresh === 0 ? 'Nothing new.' : `${fresh} new, not contacted yet.`}</>}
          {/* The server sends the newest 200 (demo-requests.service list): counts here are of those. */}
          {all.length >= DEMO_LIST_CAP && <> Showing the newest {DEMO_LIST_CAP}; the counts are of these.</>}
        </p>
        {!isLoading && !isError && (hidden > 0 || showInternal) && (
          <label className="muted" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13, marginTop: 8 }}>
            <input type="checkbox" checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} />
            Show internal / test bookings{hidden > 0 ? ` (${hidden} hidden)` : ''}
          </label>
        )}
        {!isLoading && !isError && (actionCount > 0 || onlyAction) && (
          <div style={{ marginTop: 8 }}>
            <button type="button" className={`chip chip-sm${onlyAction ? ' active' : ''}`} aria-pressed={onlyAction} onClick={toggleAction}
              title="Booked time passed over an hour ago with no outcome, or no time booked and still new after 24 hours">
              Needing action · {actionCount}
            </button>
          </div>
        )}
      </header>

      <section className="card" style={{ padding: 0, overflowX: 'auto' }}>
        {isLoading ? (
          <div className="col" style={{ gap: 8, padding: 20 }}>
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={48} />)}
          </div>
        ) : isError ? (
          <p className="body-sm" role="alert" style={{ padding: 20 }}>Couldn’t load demo requests. Refresh to try again.</p>
        ) : items.length === 0 ? (
          <p className="body-sm muted" style={{ padding: 20 }}>{onlyAction ? 'No demo needs action right now.' : hidden ? 'No real demo requests yet (only internal / test ones).' : 'No demo requests yet.'}</p>
        ) : (
          <table className="tbl acc-demo-tbl" style={{ width: '100%', fontSize: 13 }}>
            <thead>
              <tr>
                {['Who', 'Contact', 'Call booked for', 'Note', 'Status'].map((h) => <th key={h}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => {
                const when = bookedFor(r);
                return (
                <tr key={r.id}>
                  <td className="acc-demo-who">
                    <div style={{ fontWeight: 600 }}>
                      {r.name}
                      {r.internal && <span className="badge badge-vermillion acc-badge-xs" style={{ marginLeft: 6, fontSize: 10 }} title="Internal / test booking: left out of the dashboard numbers">Internal</span>}
                    </div>
                    {r.firmName && <div className="muted">{r.firmName}</div>}
                    {(r.city || r.practiceSize) && <div className="muted">{[r.city, r.practiceSize].filter(Boolean).join(' · ')}</div>}
                    {r.isAdvocate && <div className="muted">Enrolled advocate</div>}
                  </td>
                  <td className="acc-demo-contact">
                    <div><a href={`mailto:${r.email}`}>{r.email}</a></div>
                    {r.phone && (
                      <div>
                        <a href={whatsAppLink(r.phone)} target="_blank" rel="noopener noreferrer">{r.phone}</a>
                        {r.phoneVerified && <span className="muted" title="Proved with the WhatsApp code"> ✓</span>}
                      </div>
                    )}
                  </td>
                  <td className="acc-demo-when">
                    <div style={{ fontWeight: r.scheduledAt ? 600 : undefined }} className={r.scheduledAt ? undefined : 'muted'}>{when.main}</div>
                    {r.needsAction && (
                      <div><span className="badge badge-amber acc-badge-xs acc-demo-action" style={{ fontSize: 10 }}>{DEMO_ACTION_LABEL[r.needsAction]}</span></div>
                    )}
                    {when.sub && <div className="muted">{when.sub}</div>}
                    {r.meetUrl && <div><a href={r.meetUrl} target="_blank" rel="noopener noreferrer">Meet link</a></div>}
                    <div className="muted acc-demo-sent">{requestKind(r)} · sent {fmtAdminDateTime(r.submittedAt)}</div>
                  </td>
                  <td className="acc-demo-note">
                    {r.message ? <div style={{ whiteSpace: 'pre-wrap' }}>{r.message}</div> : <span className="muted">-</span>}
                  </td>
                  <td>
                    <select
                      className="input acc-demo-status"
                      aria-label={`Status for ${r.name}`}
                      value={r.status}
                      disabled={setStatus.isPending}
                      onChange={(e) => setStatus.mutate({ id: r.id, status: e.target.value as DemoStatus })}
                    >
                      {(Object.keys(STATUS_LABEL) as DemoStatus[]).map((s) => (
                        <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                    <label className="acc-demo-internal" title="Internal / test booking: left out of all dashboard numbers"
                      style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, marginTop: 8, whiteSpace: 'nowrap' }}>
                      <input type="checkbox" role="switch" checked={!!r.internalMarked} aria-checked={!!r.internalMarked}
                        disabled={setInternal.isPending}
                        onChange={(e) => setInternal.mutate({ id: r.id, internal: e.target.checked })} />
                      Internal / test booking
                    </label>
                    {demoInternalNote(r) && <div className="muted" style={{ fontSize: 11, marginTop: 4, maxWidth: 200 }}>{demoInternalNote(r)}</div>}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Set once, rarely changed: below the list and closed by default. */}
      <details className="card acc-collapsible">
        <summary>
          <span className="acc-collapsible-title">Booking hours</span>
          <span className="muted acc-collapsible-note">Demo length, open hours per day and Google Calendar</span>
        </summary>
        <DemoCalendarPanel bare />
      </details>
    </div>
  );
}
