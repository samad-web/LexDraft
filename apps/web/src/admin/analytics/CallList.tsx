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
        label="Signed up, not paid"
        icon="user"
        value={u ? fmtNum(u.total) : '—'}
        note={u ? (u.total ? 'last 90 days, call them first (internal / test accounts left out)' : 'everyone who signed up has paid') : 'not available'}
      />
      <KpiTile
        label="Never contacted"
        icon="chat"
        value={u ? fmtNum(u.uncontacted) : '—'}
        note={u && u.total ? `of ${fmtNum(u.total)} unpaid sign-ups · no call or message by a person yet` : undefined}
      />
      <KpiTile
        label="Lead response time"
        icon="pulse"
        value={!r ? '—' : r.medianHours == null ? 'No calls yet' : hoursText(r.medianHours)}
        note={!r ? 'not available'
          : r.leads === 0 ? 'no leads in the last 90 days'
          : `median to the first call or message by a person · ${responseShare(r)} · ${fmtNum(r.uncontacted)} waiting`}
        to="/admin/sales/leads"
      />
    </div>
  );
}

/** "40% within 24 h (of 10 leads at least a day old)": the share counts only leads that have had their 24 hours. */
export function responseShare(r: NonNullable<AdminCommandCenter['responseTime']>): string {
  if (r.leadsOver24h === 0) return 'no lead is a day old yet';
  const of = r.leadsOver24h != null ? ` of ${fmtNum(r.leadsOver24h)} leads at least a day old` : '';
  return `${fmtPct(r.within24hRate)} within 24 h${of}`;
}

export const hoursText = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);

/** "Signed up, not paid: call them" — the first thing on the Overview. */
export function CallList({ data }: { data: AdminCommandCenter['unpaidSignups'] }) {
  if (!data) return null;
  if (data.items.length === 0) {
    return (
      <div className="acc-allclear" role="status">
        <Icon name="check" size={18} /> Everyone who signed up in the last 90 days has paid. Nobody to chase today.
      </div>
    );
  }
  return (
    <div className="card acc-tablecard acc-calllist">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Signed up, not paid: call them</h3>
          <div className="acc-card-note">
            Newest first. A call in the first day is the best chance of a sale.
            {data.total > data.items.length ? ` Showing ${data.items.length} of ${fmtNum(data.total)}.` : ''}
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
            {data.items.map((s) => <CallRow key={s.userId} s={s} />)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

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
      <td>{s.checkoutStarted ? <strong>Reached it</strong> : <span className="acc-cell-sub">Not reached</span>}</td>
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
