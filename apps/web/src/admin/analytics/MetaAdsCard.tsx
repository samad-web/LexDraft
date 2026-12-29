import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { DatePicker, Icon } from '@lexdraft/ui';
import type { AdminCommandCenter, MetaAdsSpend, MetaAdsSpendInput } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { analyticsKeys } from './queries';
import { addDays, rangeText, spendInRange, todayIst } from './filters';
import { fmtInr, fmtNum } from './format';

/**
 * Meta ads (Instagram / Facebook): visits, sign-ups and cost per sign-up.
 * Meta does not tell DifAi what was spent, so the ₹/day is typed in here
 * (same figure as in Ads Manager) and kept on the server.
 */
export function MetaAdsCard({ meta, visitors, signups, paid, range, source }: {
  meta: MetaAdsSpend | null;
  visitors: number | null;
  signups: number;
  paid: number | null;
  range: { from: string; to: string };
  /** Where the numbers come from, shown under the title. */
  source: string;
}) {
  const [editing, setEditing] = useState(false);
  const spend = spendInRange(meta, range.from, range.to);
  const cps = spend.inr > 0 && signups > 0 ? spend.inr / signups : null;

  return (
    <div className="card acc-tablecard acc-meta">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Meta ads (Instagram / Facebook)</h3>
          <div className="acc-card-note">{source}</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          <Icon name="edit" size={14} /> {meta ? 'Change spend' : 'Add ad spend'}
        </button>
      </div>
      {editing && <SpendForm meta={meta} onDone={() => setEditing(false)} />}
      <div className="acc-meta-grid">
        <Figure label="Spent" value={spend.inr ? fmtInr(spend.inr) : '₹0'} note={meta && meta.dailyInr > 0 ? `${fmtInr(meta.dailyInr)} a day × ${spend.days} days` : 'type in your daily budget'} />
        <Figure label="Visits from ads" value={visitors == null ? '—' : fmtNum(visitors)} note={visitors == null ? 'after the tracking update' : undefined} />
        <Figure label="Sign-ups from ads" value={fmtNum(signups)} note={paid != null ? `${fmtNum(paid)} paid` : undefined} />
        <Figure
          label="Cost per sign-up"
          value={cps != null ? fmtInr(cps) : '—'}
          note={cps != null ? (visitors ? `${fmtInr(spend.inr / Math.max(1, visitors))} per visit` : undefined)
            : spend.inr > 0 ? 'no sign-ups from ads yet' : 'needs spend and sign-ups'}
        />
      </div>
      {!meta && !editing && (
        <p className="acc-footnote">Running ads? Add the daily budget from Meta Ads Manager to see what each sign-up costs.</p>
      )}
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="acc-figure">
      <div className="acc-kpi-label">{label}</div>
      <div className="acc-figure-value">{value}</div>
      {note && <div className="acc-kpi-note">{note}</div>}
    </div>
  );
}

function SpendForm({ meta, onDone }: { meta: MetaAdsSpend | null; onDone: () => void }) {
  const uid = useId();
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const today = todayIst();
  const [daily, setDaily] = useState(meta ? String(meta.dailyInr) : '200');
  const [startedOn, setStartedOn] = useState(meta?.startedOn ?? addDays(today, -6));
  const [running, setRunning] = useState(!meta?.endedOn);
  const [endedOn, setEndedOn] = useState(meta?.endedOn ?? today);
  const save = useMutation({
    mutationFn: (body: MetaAdsSpendInput) => api.put<MetaAdsSpend>('/admin/command-center/meta-ads', body),
    onSuccess: (m) => {
      qc.setQueryData<AdminCommandCenter>(analyticsKeys.command, (d) => (d ? { ...d, metaAds: m } : d));
      showToast({ type: 'sage', text: 'Ad spend saved' });
      onDone();
    },
  });
  const n = Number(daily);
  const valid = daily.trim() !== '' && Number.isInteger(n) && n >= 0 && !!startedOn && (running || endedOn >= startedOn);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (valid) save.mutate({ dailyInr: n, startedOn, endedOn: running ? null : endedOn });
  };
  return (
    <form className="acc-meta-form" onSubmit={submit}>
      <div className="acc-filter">
        <label className="acc-filter-label" htmlFor={`${uid}-d`}>₹ a day</label>
        <input id={`${uid}-d`} className="input" inputMode="numeric" value={daily} onChange={(e) => setDaily(e.target.value.replace(/[^\d]/g, ''))} />
      </div>
      <div className="acc-filter">
        <label className="acc-filter-label" htmlFor={`${uid}-s`}>Started on</label>
        <DatePicker id={`${uid}-s`} value={startedOn} max={today} onChange={setStartedOn} />
      </div>
      <label className="acc-compare">
        <input type="checkbox" checked={running} onChange={(e) => setRunning(e.target.checked)} />
        <span>Still running</span>
      </label>
      {!running && (
        <div className="acc-filter">
          <label className="acc-filter-label" htmlFor={`${uid}-e`}>Stopped on</label>
          <DatePicker id={`${uid}-e`} value={endedOn} min={startedOn} max={today} onChange={setEndedOn} />
        </div>
      )}
      <div className="acc-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>Cancel</button>
      </div>
      {save.isError && <div role="alert" className="body-sm">{save.error.message}</div>}
      {valid && <div className="acc-card-note" style={{ flexBasis: '100%' }}>From {rangeText(startedOn, running ? today : endedOn)}.</div>}
    </form>
  );
}
