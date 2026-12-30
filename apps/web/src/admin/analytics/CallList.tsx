import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { AdminCommandCenter, UnpaidSignup } from '@lexdraft/types';
import { KpiTile } from './parts';
import { whatsappLink } from './filters';
import { fmtAgo, fmtNum, fmtPct } from './format';

/** Headline figures above the call list: unpaid sign-ups, never contacted, lead response time. */
export function CallFigures({ data }: { data: AdminCommandCenter }) {
  const u = data.unpaidSignups;
  const r = data.responseTime;
  return (
    <div className="acc-kpis">
      <KpiTile
        label={`Not paid yet (${u?.days ?? 90} days)`}
        icon="user"
        value={u ? fmtNum(u.total) : '—'}
        note={u ? (u.total ? 'never paid, trial, trial ended or payment failed · internal, test and free accounts left out' : 'everyone who signed up is paying or on a free account') : 'not available'}
        to={`/admin/firms?status=unpaid,trial,trial_ended,past_due&days=${u?.days ?? 90}`}
      />
      <KpiTile
        label="Never contacted"
        icon="chat"
        value={u ? fmtNum(u.uncontacted) : '—'}
        note={u && u.total ? `of ${fmtNum(u.total)} not paid yet · open lead over 24 h old, no call, message or stage update by a person${offListText(u) ? ` · ${offListText(u)}` : ''}` : undefined}
      />
      <KpiTile
        label="Lead response time"
        icon="pulse"
        value={!r ? '—' : r.medianHours == null ? 'No calls yet' : hoursText(r.medianHours)}
        note={!r ? 'not available'
          : r.leads === 0 ? 'no leads in the last 90 days'
          : `median to first contact by a person (call, message or stage update) · ${responseShare(r)} · ${fmtNum(r.waiting ?? r.uncontacted)} waiting`}
        to="/admin/sales/leads?contact=none"
      />
    </div>
  );
}

/**
 * When the call list's "never contacted" (sign-ups) differs from the "Leads nobody has
 * contacted" bucket (all leads), say why: "15 of the 16 leads nobody has contacted signed
 * up and are on this list; 1 booked a demo without signing up". Null when they are the same.
 */
export function offListText(u: Pick<NonNullable<AdminCommandCenter['unpaidSignups']>, 'uncontacted' | 'uncontactedLeads' | 'uncontactedOffList'>): string | null {
  if (u.uncontactedLeads == null || u.uncontactedLeads === u.uncontacted) return null;
  const o = u.uncontactedOffList;
  const why = o ? [
    o.demoNoSignup ? `${fmtNum(o.demoNoSignup)} booked a demo without signing up` : null,
    o.noSignup ? `${fmtNum(o.noSignup)} came in another way (WhatsApp, added by hand…) without signing up` : null,
    o.signedUpNotListed ? `${fmtNum(o.signedUpNotListed)} signed up but ${o.signedUpNotListed === 1 ? 'is' : 'are'} not "not paid yet" (paying, or signed up over 90 days ago)` : null,
  ].filter(Boolean) : [];
  return `${fmtNum(u.uncontacted)} of the ${fmtNum(u.uncontactedLeads)} leads nobody has contacted signed up and are on this list${why.length ? `; ${why.join('; ')}` : ''}`;
}

/** "40% within 24 h (of 10 leads at least a day old)": the share counts only leads that have had their 24 hours. */
export function responseShare(r: NonNullable<AdminCommandCenter['responseTime']>): string {
  if (r.leadsOver24h === 0) return 'no lead is a day old yet';
  const of = r.leadsOver24h != null ? ` of ${fmtNum(r.leadsOver24h)} leads at least a day old` : '';
  return `${fmtPct(r.within24hRate)} within 24 h${of}`;
}

export const hoursText = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);

/** "Not paid yet: call them". `limit`: show the newest few with "See all N" (the Overview shows 5).
 *  `note` may be a function: it gets "Showing 5 of 8." (or null) and places it itself (fix round 4). */
export function CallList({ data, limit, note }: { data: AdminCommandCenter['unpaidSignups']; limit?: number; note?: ReactNode | ((showing: string | null) => ReactNode) }) {
  const [all, setAll] = useState(false);
  if (!data) return null;
  if (data.items.length === 0) {
    return (
      <div className="acc-allclear" role="status">
        <Icon name="check" size={18} /> Everyone who signed up in the last 90 days is paying or on a free account. Nobody to chase today.
      </div>
    );
  }
  const items = limit && !all ? data.items.slice(0, limit) : data.items;
  const more = data.items.length - items.length;
  const showing = data.total > items.length ? `Showing ${items.length} of ${fmtNum(data.total)}.` : null;
  return (
    <div className="card acc-tablecard acc-calllist" id="acc-calls">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Not paid yet: call them</h3>
          <div className="acc-card-note">
            {typeof note === 'function' ? note(showing) : (
              <>{note ?? 'Newest first. A call in the first day is the best chance of a sale.'}{showing ? ` ${showing}` : ''}</>
            )}
          </div>
        </div>
        <Link to="/admin/sales/leads" className="btn btn-sm no-underline">All leads</Link>
      </div>
      <div className="acc-tablecard-body">
        <table className="tbl acc-tbl">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Plan</th>
              <th scope="col">Payment page</th>
              <th scope="col">Signed up</th>
              <th scope="col">Contacted</th>
              <th scope="col"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => <CallRow key={s.userId} s={s} />)}
          </tbody>
        </table>
      </div>
      {(more > 0 || all) && (
        <div className="acc-tablecard-foot">
          <button type="button" className="btn btn-sm" aria-expanded={all} onClick={() => setAll((v) => !v)}>
            {all ? 'Show the newest 5' : `See all ${fmtNum(data.total > data.items.length ? data.items.length : data.total)}`}
          </button>
          {data.total > data.items.length && all && <span className="acc-card-note"> The newest {data.items.length} of {fmtNum(data.total)}; the rest are on the leads list.</span>}
        </div>
      )}
    </div>
  );
}

/** Shown under "Payment page" when the firm is not simply "never paid". */
const CALL_STATUS: Record<NonNullable<UnpaidSignup['status']>, string> = {
  unpaid: 'Never paid', trial: 'Trial running', trial_ended: 'Trial ended', past_due: 'Payment failed',
};

function CallRow({ s }: { s: UnpaidSignup }) {
  const wa = whatsappLink(s.phone, `Hello ${s.name.split(' ')[0]}, this is DifAi. You signed up recently. Can I help you get started?`);
  const tel = s.phone ? `tel:${s.phone.replace(/[^\d+]/g, '')}` : null;
  const open = s.leadId ? `/admin/sales?lead=${s.leadId}` : `/admin/firms/${s.firmId}`;
  return (
    <tr>
      <td>
        <Link to={open} className="acc-cell-title">{s.name}</Link>
        <span className="acc-cell-sub">{s.email}{s.phone ? ` · ${s.phone}` : ''}</span>
      </td>
      <td>{s.planPicked ? <span className="badge">{s.planPicked}</span> : <span className="acc-cell-sub">No plan picked</span>}</td>
      <td>
        {s.checkoutStarted ? <strong>Reached it</strong> : <span className="acc-cell-sub">Not reached</span>}
        {s.status && s.status !== 'unpaid' && <span className="acc-cell-sub">{CALL_STATUS[s.status]}</span>}
      </td>
      <td className="tabular">{s.daysSince === 0 ? 'Today' : s.daysSince === 1 ? 'Yesterday' : `${s.daysSince} days ago`}</td>
      <td>{s.lastContactAt ? fmtAgo(s.lastContactAt) : <strong>Not yet</strong>}</td>
      <td>
        <div className="acc-actions">
          {tel && <a href={tel} className="btn btn-sm no-underline" aria-label={`Call ${s.name}`}><Icon name="phone" size={14} /> Call</a>}
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn btn-sm no-underline" aria-label={`WhatsApp ${s.name}`}><Icon name="chat" size={14} /> WhatsApp</a>}
          <Link to={open} className="btn btn-sm no-underline">{s.leadId ? 'Lead' : 'Firm'}</Link>
        </div>
      </td>
    </tr>
  );
}
