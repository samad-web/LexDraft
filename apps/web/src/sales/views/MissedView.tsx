import { Link } from 'react-router-dom';
import type { SalesMe, SalesMissed, SalesTeamLeadCard } from '@lexdraft/types';
import { DealCard, Loading, LoadError } from '../components/bits';
import { fmtWhen, modeLabel } from '../format';
import { useMissed, useSalesViewer } from '../queries';

function Leads({ title, leads, me, empty }: { title: string; leads: SalesTeamLeadCard[]; me: SalesMe | undefined; empty: string }) {
  return (
    <section aria-label={title}>
      <h3 className="sl-section-title">{title} ({leads.length})</h3>
      {leads.length === 0 ? <div className="sl-card sl-empty">{empty}</div> : (
        <ul className="sl-list">{leads.map((l) => <DealCard key={l.id} lead={l} me={me} />)}</ul>
      )}
    </section>
  );
}

export function MissedLists({ missed, me }: { missed: SalesMissed; me: SalesMe | undefined }) {
  const noCheckIn = missed.noCheckIn ?? [];
  return (
    <>
      <Leads title="Not accepted" leads={missed.notAccepted} me={me} empty="Every new deal was accepted." />
      <section aria-label="No meeting form">
        <h3 className="sl-section-title">No meeting form after 2 hours ({missed.noOutcome.length})</h3>
        {missed.noOutcome.length === 0 ? <div className="sl-card sl-empty">All forms are in.</div> : (
          <ul className="sl-list">
            {missed.noOutcome.map((m) => (
              <li key={m.id} className="sl-card">
                <Link to={`/sales/leads/${m.leadId}`} className="sl-row-title sl-tap-link">{m.leadName}</Link>
                <div className="sl-row-sub">{modeLabel(me, m.mode)} · {fmtWhen(m.startsAt)} · {m.assignedToName ?? 'Unassigned'}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Overdue tasks">
        <h3 className="sl-section-title">Overdue tasks ({missed.overdueTasks.length})</h3>
        {missed.overdueTasks.length === 0 ? <div className="sl-card sl-empty">No overdue tasks.</div> : (
          <ul className="sl-list">
            {missed.overdueTasks.map((t) => (
              <li key={t.id} className="sl-card">
                <div className="sl-row-title">{t.title}</div>
                <div className="sl-row-sub">
                  {t.leadId ? <Link to={`/sales/leads/${t.leadId}`} className="sl-tap-link">{t.leadName ?? 'Lead'}</Link> : t.leadName} · due {fmtWhen(t.dueAt)}
                  {' · '}{me?.team.find((p) => p.id === t.assignedToId)?.name ?? 'Unassigned'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-label="Visits without check-in">
        <h3 className="sl-section-title">Visits without check-in ({noCheckIn.length})</h3>
        {noCheckIn.length === 0 ? <div className="sl-card sl-empty">Every visit in the last 7 days has a check-in.</div> : (
          <ul className="sl-list">
            {noCheckIn.map((m) => (
              <li key={m.id} className="sl-card">
                <Link to={`/sales/leads/${m.leadId}`} className="sl-row-title sl-tap-link">{m.leadName}</Link>
                <div className="sl-row-sub">
                  {fmtWhen(m.startsAt)} · {m.assignedToName ?? 'Unassigned'}{m.leadCity ? ` · ${m.leadCity}` : ''}
                  {' · '}{m.status === 'HELD' ? 'Form says held' : 'No form yet'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Leads title="Replies nobody answered" leads={missed.unanswered} me={me} empty="Every reply was answered." />
      <Leads title="Unassigned" leads={missed.unassigned} me={me} empty="Every deal has an owner." />
    </>
  );
}

/** Managers: what slipped. */
export function MissedView() {
  const me = useSalesViewer();
  const q = useMissed(true);
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} retry={() => void q.refetch()} />;
  return <MissedLists missed={q.data} me={me} />;
}
