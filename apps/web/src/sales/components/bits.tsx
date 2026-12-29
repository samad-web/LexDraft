import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { SalesAssignee, SalesMe, SalesTeamLeadCard, SalesTemperature } from '@lexdraft/types';
import { errorText } from '../api';
import { fmtWhen, isManager, modeLabel, stageLabel, TEMP_LABEL, telHref } from '../format';
import { revealPhone, useAssign } from '../queries';
import { useUIStore } from '@/store/ui';

export const TempMark = ({ t }: { t: SalesTemperature }) => <span className="sl-temp" data-temp={t}>{TEMP_LABEL[t]}</span>;

/** "Call": reveals the full number (logged on the server), then dials it. */
export function CallButton({ leadId, label = 'Call', className = 'btn btn-primary', onPhone }: {
  leadId: string; label?: string; className?: string; onPhone?: (phone: string) => void;
}) {
  const [phone, setPhone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const showToast = useUIStore((s) => s.showToast);
  if (phone) {
    return <a className={`${className} no-underline`} href={telHref(phone)}><Icon name="phone" size={15} /> {phone}</a>;
  }
  const go = async () => {
    setBusy(true);
    try {
      const p = await revealPhone(leadId);
      setPhone(p);
      onPhone?.(p);
      window.location.href = telHref(p);
    } catch (err) {
      showToast({ type: 'vermillion', text: errorText(err, 'Could not get the number. Try again.') });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={className} onClick={() => void go()} disabled={busy}>
      <Icon name="phone" size={15} /> {busy ? 'Getting number…' : label}
    </button>
  );
}

/** Managers: give a lead to someone (or back to Unassigned). */
export function AssignSelect({ lead, team, compact }: { lead: Pick<SalesTeamLeadCard, 'id' | 'name' | 'assignedToId'>; team: SalesAssignee[]; compact?: boolean }) {
  const assign = useAssign();
  const showToast = useUIStore((s) => s.showToast);
  return (
    <select
      className={`input${compact ? ' input-sm' : ''}`}
      aria-label={`Give ${lead.name} to`}
      value={lead.assignedToId ?? ''}
      disabled={assign.isPending}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const userId = e.target.value || null;
        assign.mutate({ leadId: lead.id, userId }, {
          onSuccess: () => showToast({ type: 'sage', text: userId ? `Given to ${team.find((t) => t.id === userId)?.name ?? 'them'}` : 'Moved to Unassigned' }),
          onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not assign the lead.') }),
        });
      }}
    >
      <option value="">Unassigned</option>
      {team.map((t) => <option key={t.id} value={t.id}>{t.name}{t.available ? '' : ' (away)'}</option>)}
    </select>
  );
}

/** One deal: name, city, stage, temperature, next meeting, waiting-to-accept. */
export function DealCard({ lead, me }: { lead: SalesTeamLeadCard; me: SalesMe | undefined }) {
  return (
    <li className="sl-card sl-row">
      <Link to={`/sales/leads/${lead.id}`} className="sl-deal" aria-label={`Open ${lead.name}`}>
        <div className="sl-row-title">{lead.name}</div>
        <div className="sl-meta">
          {lead.city && <span>{lead.city}</span>}
          <span>{stageLabel(me, lead.stage)}</span>
          <TempMark t={lead.temperature} />
          {lead.acceptDueAt && !lead.acceptedAt && <span className="sl-pill sl-pill-ink">Waiting to accept</span>}
          {lead.outcomeMissing && <span className="sl-pill sl-pill-ink">Form missing</span>}
        </div>
        {lead.nextMeeting && <div className="sl-row-sub">{modeLabel(me, lead.nextMeeting.mode)} · {fmtWhen(lead.nextMeeting.startsAt)}</div>}
        {!lead.nextMeeting && lead.nextFollowUpAt && <div className="sl-row-sub">Follow up {fmtWhen(lead.nextFollowUpAt)}</div>}
        {isManager(me?.role) && <div className="sl-row-sub">{lead.assignedToName ?? 'Unassigned'}</div>}
      </Link>
      {isManager(me?.role) && me && <AssignSelect lead={lead} team={me.team} compact />}
    </li>
  );
}

export function YesNo({ name, value, onChange, legend, error }: {
  name: string; value: '' | 'yes' | 'no'; onChange: (v: 'yes' | 'no') => void; legend: string; error?: string | undefined;
}) {
  return (
    <fieldset className="sl-field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="sl-legend" style={{ marginBottom: 6 }}>{legend}</legend>
      <div className="sl-choice" role="radiogroup" aria-label={legend}>
        {(['yes', 'no'] as const).map((v) => (
          <label key={v}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            {v === 'yes' ? 'Yes' : 'No'}
          </label>
        ))}
      </div>
      {error && <div className="sl-field-error" role="alert">{error}</div>}
    </fieldset>
  );
}

export function Choice<T extends string>({ name, value, options, onChange, legend, error }: {
  name: string; value: T | ''; options: Array<{ key: T; label: string }>; onChange: (v: T) => void; legend: string; error?: string | undefined;
}) {
  return (
    <fieldset className="sl-field" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="sl-legend" style={{ marginBottom: 6 }}>{legend}</legend>
      <div className="sl-choice" role="radiogroup" aria-label={legend}>
        {options.map((o) => (
          <label key={o.key}>
            <input type="radio" name={name} value={o.key} checked={value === o.key} onChange={() => onChange(o.key)} />
            {o.label}
          </label>
        ))}
      </div>
      {error && <div className="sl-field-error" role="alert">{error}</div>}
    </fieldset>
  );
}

export function Loading({ what = 'Loading…' }: { what?: string }) {
  return <div className="sl-empty" role="status">{what}</div>;
}

export function LoadError({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="sl-error" role="alert">
      {errorText(error, 'Could not load this. Check your connection.')}{' '}
      {retry && <button type="button" className="btn btn-sm" onClick={retry}>Try again</button>}
    </div>
  );
}
