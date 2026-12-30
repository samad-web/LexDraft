import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Badge, DatePicker, Select, Skeleton } from '@lexdraft/ui';
import type { AdminComplimentaryAccount, ComplimentaryGrantResponse, ComplimentaryPlan } from '@lexdraft/types';
import { Field, Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { adminApi } from '../api';
import { freeAccountLabel } from '../free-account';
import { istToday } from '../ist-today';
import { noActivityText } from '../dates';
import {
  fmtDay, istDay, useCompTaskDone, useComplimentary, useEndComplimentary, useGrantComplimentary, useUpdateComplimentary,
} from '../billing-queries';

// =============================================================================
// Free accounts (complimentary-accounts.md): give someone DifAi at ₹0, see who
// has it, how much they use it, and the follow-up tasks it made for the team.
// Replaces the server script. Free accounts are never counted as revenue.
// =============================================================================

const PLAN_OPTIONS: Array<{ value: ComplimentaryPlan; label: string }> = [
  { value: 'advocate', label: 'Advocate (1 advocate)' },
  { value: 'chambers', label: 'Chambers (3 advocates)' },
  { value: 'law_firm', label: 'Firm (8 advocates)' },
];
const DEFAULT_CREDITS = 100_000;

type View = 'current' | 'ending' | 'ended' | 'all';

const errMsg = (e: unknown, fallback: string) => (e as Error)?.message || fallback;
const credits = (n: number | null) => (n == null ? 'plan default' : n >= DEFAULT_CREDITS ? 'Unlimited (fair use)' : n.toLocaleString('en-IN'));

const ONE_LINE = { whiteSpace: 'nowrap' } as const;

/** The end of a free account, one line, the day only (fmtDay never shows a time). */
export function stateBadge(a: Pick<AdminComplimentaryAccount, 'state' | 'until' | 'endedAt'>) {
  if (a.state === 'ended') return <Badge style={ONE_LINE}>Ended{a.endedAt ? ` ${fmtDay(a.endedAt)}` : a.until ? ` ${fmtDay(a.until)}` : ''}</Badge>;
  if (a.state === 'ending_soon') return <Badge tone="amber" style={ONE_LINE}>Ends {fmtDay(a.until!)}</Badge>;
  return <Badge tone="sage" style={ONE_LINE}>{a.until ? `Until ${fmtDay(a.until)}` : 'No end date'}</Badge>;
}

/** "Given" cell: one line (the day, by whom); the reason and who asked go in the tooltip
 *  and, for the reason, one line under the person (admin polish 2026-12-29). */
export function givenText(a: Pick<AdminComplimentaryAccount, 'grantedAt' | 'grantedBy' | 'note' | 'requestedBy'>): { line: string; by: string; title: string } {
  const day = a.grantedAt ? fmtDay(a.grantedAt) : '—';
  const by = a.grantedBy ? `by ${a.grantedBy}` : a.grantedAt ? '(server script)' : '';
  const title = [`Given ${day}${by ? ` ${by}` : ''}`, a.note ? `Why: ${a.note}` : '', a.requestedBy ? `Asked by ${a.requestedBy}` : ''].filter(Boolean).join('\n');
  return { line: day, by, title };
}

/** "Today" / "Yesterday" / "5 days ago" in India calendar days (a visit at 11 pm yesterday is "Yesterday", not "Today"). */
export function ago(iso: string | null, now = new Date(), createdAt?: string | null): string {
  if (!iso) return noActivityText(createdAt);
  const dayNo = (d: Date) => Math.floor(Date.parse(istToday(d)) / 86_400_000);
  const days = dayNo(now) - dayNo(new Date(iso));
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return days < 60 ? `${days} days ago` : fmtDay(iso);
}

export function ComplimentaryView() {
  const { data, isLoading, isError, error } = useComplimentary();
  const [view, setView] = useState<View>('current');
  const [search, setSearch] = useState('');
  const [giving, setGiving] = useState(false);
  const [editing, setEditing] = useState<{ kind: 'extend' | 'credits' | 'end'; account: AdminComplimentaryAccount } | null>(null);

  const items = useMemo(() => {
    const t = search.trim().toLowerCase();
    return (data?.items ?? []).filter((a) => {
      if (view === 'current' && a.state === 'ended') return false;
      if (view === 'ending' && a.state !== 'ending_soon') return false;
      if (view === 'ended' && a.state !== 'ended') return false;
      if (!t) return true;
      return [a.firmName, a.ownerName, a.ownerEmail, a.ownerPhone, a.note, a.requestedBy].some((v) => v?.toLowerCase().includes(t));
    });
  }, [data, view, search]);
  const s = data?.summary;

  return (
    <div className="col stagger complimentary-view" style={{ gap: 24 }}>
      <header className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 320px' }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Clients</div>
          <h1 className="display-md">Free accounts</h1>
          <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 640, lineHeight: 1.55 }}>
            Accounts DifAi gives at no charge. Each one makes follow-up tasks for the team (a welcome call, a usage check
            and a review) that also show in Sales → Tasks. Free accounts are never counted as revenue.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setGiving(true)}>Give a free account</button>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {[
          ['Free now', s?.active, 'Current free accounts'],
          ['Ending soon', s?.endingSoon, 'End date within 14 days'],
          ['Open tasks', s?.openTasks, s?.overdueTasks ? `${s.overdueTasks} late` : 'None late'],
          ['Ended', s?.ended, 'Ended by hand or by date'],
        ].map(([l, v, hint]) => (
          <div key={String(l)} className="card" style={{ padding: 16 }}>
            <div className="eyebrow">{l}</div>
            <div className="display tabular" style={{ fontSize: 26, fontWeight: 600, marginTop: 6 }}>{isLoading ? '…' : String(v ?? 0)}</div>
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{hint}</div>
          </div>
        ))}
      </div>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Show">
          {([['current', 'Free now'], ['ending', 'Ending soon'], ['ended', 'Ended'], ['all', 'All']] as Array<[View, string]>).map(([v, l]) => (
            <button key={v} type="button" className={`chip${view === v ? ' active' : ''}`} aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>
          ))}
        </div>
        <span className="spacer" />
        <input className="input" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email, phone or reason"
          aria-label="Search free accounts" style={{ flex: '1 1 220px', maxWidth: 360 }} />
      </div>

      {isError ? <div role="alert" className="card" style={{ padding: 16 }}>Could not load free accounts. {errMsg(error, '')}</div> : (
        <div className="admin-tablewrap" style={{ overflowX: 'auto', maxWidth: '100%' }}>
          <table className="tbl">
            <thead>
              <tr><th>Who</th><th>Plan</th><th>Credits this month</th><th>Last active</th><th>Given</th><th>Ends</th><th>Follow-up</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {isLoading && <tr><td colSpan={8}><Skeleton height={48} /></td></tr>}
              {items.map((a) => <AccountRow key={a.firmId} a={a} onEdit={(kind) => setEditing({ kind, account: a })} />)}
              {!isLoading && items.length === 0 && (
                <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 32 }}>
                  {view === 'current' ? 'No free accounts right now. Use "Give a free account" to add one.' : 'Nothing here.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {giving && <GiveModal onClose={() => setGiving(false)} />}
      {editing && <EditModal kind={editing.kind} account={editing.account} onClose={() => setEditing(null)} />}
    </div>
  );
}

function AccountRow({ a, onEdit }: { a: AdminComplimentaryAccount; onEdit: (k: 'extend' | 'credits' | 'end') => void }) {
  const done = useCompTaskDone();
  const showToast = useUIStore((st) => st.showToast);
  const given = givenText(a);
  const pct = a.creditsPerMonth ? Math.min(100, Math.round((a.creditsUsedThisMonth / a.creditsPerMonth) * 100)) : 0;
  return (
    <tr>
      <td>
        <Link to={`/admin/firms/${a.firmId}`} style={{ fontWeight: 600 }}>{a.ownerName ?? a.firmName}</Link>
        {freeAccountLabel(a.note) !== 'Free account' && (
          <Badge tone="cream" style={{ marginLeft: 6, whiteSpace: 'nowrap' }}>{freeAccountLabel(a.note)}</Badge>
        )}
        {a.ownerName && a.firmName !== a.ownerName && <div style={{ fontSize: 12 }}>{a.firmName}</div>}
        <div className="muted" style={{ fontSize: 11 }}>
          {a.ownerEmail}
          {a.ownerPhone && <> · <a href={`https://wa.me/${a.ownerPhone.replace(/^\+/, '')}`} target="_blank" rel="noreferrer">{a.ownerPhone}</a></>}
        </div>
        {/* A short note is already the badge ("Free account · Partner account"): say it once. */}
        {a.note && freeAccountLabel(a.note) === 'Free account' && (
          <div className="muted" title={a.note} style={{ fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Why: {a.note}
          </div>
        )}
        {a.leadId && <Link className="body-sm" to={`/admin/sales?lead=${a.leadId}`}>Sales lead</Link>}
      </td>
      <td style={{ fontSize: 13 }}>{a.planLabel}</td>
      <td style={{ fontSize: 12, minWidth: 110 }}>
        {/* Review round 5: the 1,00,000 "no real limit" cap reads "Unlimited (fair use)", not "0 of 1,00,000". */}
        {a.creditsPerMonth != null && a.creditsPerMonth >= DEFAULT_CREDITS ? (
          <>
            <span>Unlimited (fair use)</span>
            <div className="muted"><span className="tabular">{a.creditsUsedThisMonth.toLocaleString('en-IN')}</span> used this month</div>
          </>
        ) : (
          <>
            <span className="tabular">{a.creditsUsedThisMonth.toLocaleString('en-IN')}</span>
            <span className="muted"> of {credits(a.creditsPerMonth)}</span>
          </>
        )}
        {a.creditsPerMonth != null && a.creditsPerMonth < DEFAULT_CREDITS && (
          <div aria-hidden style={{ height: 4, borderRadius: 2, background: 'var(--border-subtle)', marginTop: 4 }}>
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 2, background: 'var(--text-primary)' }} />
          </div>
        )}
      </td>
      <td style={{ fontSize: 12 }}>{ago(a.lastActiveAt, undefined, a.grantedAt)}</td>
      <td style={{ fontSize: 12 }} title={given.title}>
        <div style={{ whiteSpace: 'nowrap' }}>{given.line}</div>
        {given.by && <div className="muted" style={{ fontSize: 11, maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{given.by}</div>}
      </td>
      <td style={{ fontSize: 12 }}>{stateBadge(a)}</td>
      <td style={{ fontSize: 12, minWidth: 170 }}>
        {a.openTasks.length === 0 ? <span className="muted">No open tasks</span> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {a.openTasks.map((t) => (
              <li key={t.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <label className="acc-check-hit">
                  <input type="checkbox" aria-label={`Done: ${t.title}`} disabled={done.isPending} style={{ marginTop: 2 }}
                    onChange={() => done.mutate({ id: t.id, done: true }, {
                      onSuccess: () => showToast({ type: 'sage', text: 'Task done' }),
                      onError: (e) => showToast({ type: 'vermillion', text: errMsg(e, 'Couldn’t save') }),
                    })} />
                </label>
                <span>
                  {t.title.replace(/^Free account · [^:]+: /, '')}
                  <span className="muted"> · {t.overdue ? <strong style={{ color: 'var(--text-primary)' }}>late, </strong> : ''}due {fmtDay(t.dueAt)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </td>
      <td>
        {a.state !== 'ended' || a.endedAt == null ? (
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => onEdit('extend')}>Extend</button>
            <button type="button" className="btn btn-sm" onClick={() => onEdit('credits')}>Credits</button>
            {a.endedAt == null && <button type="button" className="btn btn-sm btn-ghost" onClick={() => onEdit('end')}>End</button>}
          </div>
        ) : <span className="muted body-sm">—</span>}
      </td>
    </tr>
  );
}

// ---- give a free account ------------------------------------------------------

function GiveModal({ onClose }: { onClose: () => void }) {
  const grant = useGrantComplimentary();
  const showToast = useUIStore((st) => st.showToast);
  const [key] = useState(() => crypto.randomUUID());
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [f, setF] = useState({ name: '', email: '', phone: '', practiceName: '', plan: 'advocate' as ComplimentaryPlan,
    credits: String(DEFAULT_CREDITS), noEnd: true, until: '', note: '', requestedBy: '' });
  const [firm, setFirm] = useState<{ id: string; label: string } | null>(null);
  const [lookup, setLookup] = useState('');
  const [result, setResult] = useState<ComplimentaryGrantResponse | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const users = useQuery({
    queryKey: ['admin', 'users', { q: lookup, for: 'complimentary' }],
    queryFn: () => adminApi.listUsers({ q: lookup }),
    enabled: mode === 'existing' && lookup.trim().length >= 2,
  });

  const creditsNum = Number(f.credits);
  const creditsOk = Number.isFinite(creditsNum) && creditsNum >= 0 && creditsNum <= DEFAULT_CREDITS;
  const valid = f.note.trim().length >= 3 && creditsOk && (f.noEnd || !!f.until)
    && (mode === 'new' ? f.name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(f.email.trim()) : !!firm);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || grant.isPending) return;
    const common = { key, plan: f.plan, creditsPerMonth: creditsNum, until: f.noEnd ? null : f.until, note: f.note.trim(), requestedBy: f.requestedBy.trim() || null };
    grant.mutate(mode === 'new'
      ? { mode: 'new', ...common, name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim() || null, practiceName: f.practiceName.trim() || null }
      : { mode: 'existing', ...common, firmId: firm!.id }, {
      onSuccess: (r) => { setResult(r); showToast({ type: 'sage', text: r.duplicate ? 'Already given' : 'Free account given' }); },
    });
  };

  if (result) {
    return (
      <Modal open onClose={onClose} title={result.duplicate ? 'Already given' : 'Free account given'}
        footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}>
        <div className="col" style={{ gap: 12 }}>
          <p className="body-sm" style={{ margin: 0 }}>
            {result.created ? 'A new account was made.' : 'The account is now free.'}{' '}
            {result.taskIds.length > 0 && `${result.taskIds.length} follow-up tasks were added for you (also in Sales → Tasks).`}
            {result.created && (result.welcomeEmailSent ? ' A welcome email with these steps was sent.' : ' The welcome email could not be sent: send the steps below yourself.')}
          </p>
          {result.signInSteps && (
            <>
              <div className="field-label">What to tell them (no password is needed from you)</div>
              <pre className="card" style={{ padding: 12, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13, margin: 0 }}>{result.signInSteps}</pre>
              <button type="button" className="btn" style={{ alignSelf: 'flex-start' }}
                onClick={() => { void navigator.clipboard?.writeText(result.signInSteps); showToast({ type: 'sage', text: 'Copied' }); }}>Copy for WhatsApp</button>
            </>
          )}
          <Link to={`/admin/firms/${result.firmId}`} onClick={onClose}>Open the firm</Link>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="Give a free account" onSubmit={submit}
      description="The person gets the plan at ₹0 with the credits you choose. Nothing is charged and no invoice is made."
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={!valid || grant.isPending}>{grant.isPending ? 'Giving…' : 'Give free account'}</button>
      </>}>
      <div className="col" style={{ gap: 14 }}>
        <div className="row" style={{ gap: 6 }} role="tablist" aria-label="Who">
          <button type="button" role="tab" aria-selected={mode === 'new'} className={`chip${mode === 'new' ? ' active' : ''}`} onClick={() => setMode('new')}>New person</button>
          <button type="button" role="tab" aria-selected={mode === 'existing'} className={`chip${mode === 'existing' ? ' active' : ''}`} onClick={() => setMode('existing')}>Existing account</button>
        </div>
        {mode === 'new' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <Field label="Name" required><input className="input" value={f.name} onChange={set('name')} maxLength={120} autoComplete="off" /></Field>
            <Field label="Email" required><input className="input" type="email" value={f.email} onChange={set('email')} maxLength={254} autoComplete="off" /></Field>
            <Field label="WhatsApp number" hint="optional"><input className="input" type="tel" value={f.phone} onChange={set('phone')} placeholder="98765 43210" maxLength={24} /></Field>
            <Field label="Practice name" hint="optional"><input className="input" value={f.practiceName} onChange={set('practiceName')} maxLength={120} placeholder="Defaults to the name" /></Field>
          </div>
        ) : (
          <div className="col" style={{ gap: 8 }}>
            <Field label="Find the account" help="Search by name, email or phone, then pick the person.">
              <input className="input" type="search" value={lookup} onChange={(e) => { setLookup(e.target.value); setFirm(null); }} placeholder="Name, email or phone" />
            </Field>
            {firm ? (
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <Badge tone="cobalt">{firm.label}</Badge>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFirm(null)}>Change</button>
              </div>
            ) : users.data && (
              <ul className="card" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto' }}>
                {users.data.filter((u) => u.firmId && !u.isSuperadmin).slice(0, 20).map((u) => (
                  <li key={u.id}>
                    <button type="button" className="row-clickable" onClick={() => setFirm({ id: u.firmId!, label: `${u.name} · ${u.firmName ?? ''}` })}
                      style={{ width: '100%', textAlign: 'left', padding: '10px 12px', background: 'transparent', border: 0, borderBottom: '1px solid var(--border-subtle)', color: 'inherit', font: 'inherit', cursor: 'pointer' }}>
                      <div style={{ fontWeight: 600 }}>{u.name} <span className="muted" style={{ fontWeight: 400 }}>· {u.firmName}</span></div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        {u.email}{u.freePlan ? ' · free launch' : u.planStatus ? ` · ${u.selectedPlan ?? ''} ${u.planStatus}` : ''}
                      </div>
                    </button>
                  </li>
                ))}
                {users.data.length === 0 && <li className="muted body-sm" style={{ padding: 12 }}>No one found.</li>}
              </ul>
            )}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <Field label="Plan" required>
            <Select value={f.plan} onChange={(v) => setF((x) => ({ ...x, plan: v }))} options={PLAN_OPTIONS} />
          </Field>
          <Field label="AI credits a month" required help={`${DEFAULT_CREDITS.toLocaleString('en-IN')} = unlimited (fair use; most use under 300).`}>
            <input className="input" type="number" min={0} max={DEFAULT_CREDITS} step={1} value={f.credits} onChange={set('credits')} aria-invalid={!creditsOk} />
          </Field>
        </div>

        <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="col">
          <legend className="field-label" style={{ marginBottom: 6 }}>Free until</legend>
          <div className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="row body-sm" style={{ gap: 6, alignItems: 'center' }}>
              <input type="radio" name="comp-end" checked={f.noEnd} onChange={() => setF((x) => ({ ...x, noEnd: true }))} /> No end date
            </label>
            <label className="row body-sm" style={{ gap: 6, alignItems: 'center' }}>
              <input type="radio" name="comp-end" checked={!f.noEnd} onChange={() => setF((x) => ({ ...x, noEnd: false }))} /> Until a date
            </label>
            {!f.noEnd && (
              <div style={{ flex: '1 1 180px', maxWidth: 240 }}>
                <DatePicker value={f.until} min={istDay(1)} onChange={(v) => setF((x) => ({ ...x, until: v }))} placeholder="Last free day" />
              </div>
            )}
          </div>
        </fieldset>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <Field label="Why" required wide help="Kept on the account and in the audit log.">
            <textarea className="input" value={f.note} onChange={set('note')} maxLength={300} placeholder="Bar association office bearer, pilot for a district bar…" style={{ minHeight: 72 }} />
          </Field>
          <Field label="Who asked for it" hint="optional"><input className="input" value={f.requestedBy} onChange={set('requestedBy')} maxLength={120} placeholder="Riyaz, a referral…" /></Field>
        </div>
        {mode === 'new' && (
          <p className="muted body-sm" style={{ margin: 0 }}>
            You never type or see a password. The person sets their own with “Forgot password” on the sign-in page; we email them the steps.
          </p>
        )}
        {grant.isError && <div role="alert" className="body-sm">{errMsg(grant.error, 'Couldn’t give the free account')}</div>}
      </div>
    </Modal>
  );
}

// ---- extend / credits / end ----------------------------------------------------

function EditModal({ kind, account, onClose }: { kind: 'extend' | 'credits' | 'end'; account: AdminComplimentaryAccount; onClose: () => void }) {
  const update = useUpdateComplimentary();
  const end = useEndComplimentary();
  const showToast = useUIStore((st) => st.showToast);
  const [noEnd, setNoEnd] = useState(!account.until);
  const [until, setUntil] = useState('');
  const [creditsIn, setCreditsIn] = useState(String(account.creditsPerMonth ?? DEFAULT_CREDITS));
  const [reason, setReason] = useState('');
  const who = account.ownerName ?? account.firmName;
  const pending = update.isPending || end.isPending;
  const err = update.error ?? end.error;
  const n = Number(creditsIn);
  const valid = reason.trim().length >= 3 && (kind !== 'extend' || noEnd || !!until) && (kind !== 'credits' || (Number.isFinite(n) && n >= 0 && n <= DEFAULT_CREDITS));

  const done = (text: string) => { showToast({ type: 'sage', text }); onClose(); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || pending) return;
    if (kind === 'end') end.mutate({ firmId: account.firmId, reason: reason.trim() }, { onSuccess: () => done('Free access ended') });
    else if (kind === 'extend') update.mutate({ firmId: account.firmId, body: { until: noEnd ? null : until, reason: reason.trim() } }, { onSuccess: () => done('End date saved') });
    else update.mutate({ firmId: account.firmId, body: { creditsPerMonth: n, reason: reason.trim() } }, { onSuccess: () => done('Credits saved') });
  };

  const title = kind === 'end' ? `End free access for ${who}?` : kind === 'extend' ? `Change the end date for ${who}` : `Change credits for ${who}`;
  const description = kind === 'end'
    ? 'Their plan ends now. Next time they open DifAi they are asked to pick a paid plan (older free-launch accounts go back to the free launch plan). Open follow-up tasks are closed.'
    : kind === 'extend' ? `Now: ${account.until ? `until ${fmtDay(account.until)}` : 'no end date'}. A new end date gets its own reminder task.`
      : `Now: ${account.creditsPerMonth != null && account.creditsPerMonth >= DEFAULT_CREDITS ? 'unlimited (fair use)' : `${credits(account.creditsPerMonth)} a month`}. A lower number takes effect from next month.`;

  return (
    <Modal open onClose={onClose} title={title} description={description} onSubmit={submit}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className={kind === 'end' ? 'btn btn-danger' : 'btn btn-primary'} disabled={!valid || pending}>
          {pending ? 'Saving…' : kind === 'end' ? 'End free access' : 'Save'}
        </button>
      </>}>
      <div className="col" style={{ gap: 14 }}>
        {kind === 'extend' && (
          <div className="row" style={{ gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="row body-sm" style={{ gap: 6, alignItems: 'center' }}>
              <input type="radio" name="ext-end" checked={noEnd} onChange={() => setNoEnd(true)} /> No end date
            </label>
            <label className="row body-sm" style={{ gap: 6, alignItems: 'center' }}>
              <input type="radio" name="ext-end" checked={!noEnd} onChange={() => setNoEnd(false)} /> Until a date
            </label>
            {!noEnd && <div style={{ flex: '1 1 180px', maxWidth: 240 }}><DatePicker value={until} min={istDay(1)} onChange={setUntil} placeholder="Last free day" /></div>}
          </div>
        )}
        {kind === 'credits' && (
          <Field label="AI credits a month" help={`${DEFAULT_CREDITS.toLocaleString('en-IN')} = unlimited (fair use).`}>
            <input className="input" type="number" min={0} max={DEFAULT_CREDITS} value={creditsIn} onChange={(e) => setCreditsIn(e.target.value)} />
          </Field>
        )}
        <Field label="Reason" required help="Kept in the audit log.">
          <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </Field>
        {err && <div role="alert" className="body-sm">{errMsg(err, 'Couldn’t save')}</div>}
      </div>
    </Modal>
  );
}
