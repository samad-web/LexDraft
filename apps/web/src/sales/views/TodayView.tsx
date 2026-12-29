import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { SalesMe, SalesToday, SalesTodayItem } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText } from '../api';
import { CallButton, Loading, LoadError } from '../components/bits';
import { OutcomeSheet } from '../components/OutcomeSheet';
import { dayKey, fmtTime, fmtWhen, KIND_LABEL, modeLabel } from '../format';
import { useAccept, useSalesViewer, useToday } from '../queries';

/** Oldest first; overdue items keep their time so they sit at the top. */
export const sortToday = (items: SalesTodayItem[]) => [...items].sort((a, b) => a.at.localeCompare(b.at));

const COUNT_LABELS: Array<[keyof SalesToday['counts'], string]> = [
  ['meetings', 'Meetings'], ['tasks', 'Tasks'], ['followUps', 'Follow-ups'], ['replies', 'Replies'], ['accept', 'To accept'], ['overdue', 'Overdue'],
];

export function TodayCounts({ counts }: { counts: SalesToday['counts'] }) {
  return (
    <div className="sl-counts" aria-label="Today in numbers">
      {COUNT_LABELS.map(([k, label]) => (
        <div className="sl-count" key={k}><b>{counts[k]}</b><span>{label}</span></div>
      ))}
    </div>
  );
}

export function TodayRow({ item, me, onOutcome }: { item: SalesTodayItem; me: SalesMe | undefined; onOutcome: (i: SalesTodayItem) => void }) {
  const accept = useAccept();
  const showToast = useUIStore((s) => s.showToast);
  const m = item.meeting;
  const sameDay = dayKey(item.at) === dayKey(new Date());
  return (
    <li className="sl-card sl-row" data-overdue={item.overdue ? 'true' : 'false'}>
      <div className="sl-row-top">
        <div className="sl-row-when">{sameDay ? fmtTime(item.at) : fmtWhen(item.at)}</div>
        <div className="sl-row-main">
          <div className="sl-meta">
            <span className="sl-pill">{KIND_LABEL[item.kind]}</span>
            {item.overdue && <span className="sl-pill sl-pill-ink">Overdue</span>}
            {m && <span>{modeLabel(me, m.mode)}</span>}
          </div>
          <div className="sl-row-title">{item.title}</div>
          {item.leadName && <div className="sl-row-sub">{item.leadName}{item.phoneMasked ? ` · ${item.phoneMasked}` : ''}</div>}
          {m?.mode === 'VISIT' && m.address && (
            <div className="sl-row-sub">{m.address}{m.mapUrl && <> · <a href={m.mapUrl} target="_blank" rel="noreferrer">Map</a></>}</div>
          )}
          {m?.mode === 'VIDEO' && m.joinUrl && <div className="sl-row-sub"><a href={m.joinUrl} target="_blank" rel="noreferrer">Join the call</a></div>}
        </div>
      </div>
      {item.leadId && (
        <div className="sl-row-actions">
          {item.kind === 'accept' ? (
            <button type="button" className="btn btn-primary" disabled={accept.isPending}
              onClick={() => accept.mutate(item.leadId!, {
                onSuccess: () => showToast({ type: 'sage', text: 'Accepted' }),
                onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not accept.') }),
              })}>
              {accept.isPending ? 'Accepting…' : 'Accept'}
            </button>
          ) : m?.outcomeMissing ? (
            <button type="button" className="btn btn-primary" onClick={() => onOutcome(item)}>Fill the meeting form</button>
          ) : (
            <CallButton leadId={item.leadId} />
          )}
          <Link to={`/sales/leads/${item.leadId}?tab=chat`} className="btn no-underline"><Icon name="chat" size={15} /> WhatsApp</Link>
          <Link to={`/sales/leads/${item.leadId}`} className="btn no-underline">Open</Link>
        </div>
      )}
    </li>
  );
}

export function TodayList({ today, me, onOutcome }: { today: SalesToday; me: SalesMe | undefined; onOutcome: (i: SalesTodayItem) => void }) {
  const items = sortToday(today.items);
  return (
    <>
      <TodayCounts counts={today.counts} />
      {items.length === 0 ? (
        <div className="sl-card sl-empty">Nothing due today. Check your deals for leads to call.</div>
      ) : (
        <ul className="sl-list" aria-label="Today">
          {items.map((i, n) => <TodayRow key={`${i.kind}-${i.leadId ?? ''}-${i.at}-${n}`} item={i} me={me} onOutcome={onOutcome} />)}
        </ul>
      )}
    </>
  );
}

export function TodayView() {
  const me = useSalesViewer();
  const today = useToday();
  const [outcome, setOutcome] = useState<SalesTodayItem | null>(null);
  return (
    <>
      {today.isPending ? <Loading /> : today.isError ? <LoadError error={today.error} retry={() => void today.refetch()} /> : (
        <TodayList today={today.data} me={me} onOutcome={setOutcome} />
      )}
      {outcome?.meeting && <OutcomeSheet meeting={outcome.meeting} me={me} onClose={() => setOutcome(null)} />}
    </>
  );
}
