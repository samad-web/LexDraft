import { useEffect, useState, type CSSProperties } from 'react';
import { Skeleton } from '@lexdraft/ui';
import type { SalesRole, SalesStaffInput, SalesStaffMember, SalesStaffRemoval, SalesTeamSettings } from '@lexdraft/types';
import {
  salesTeamApi, useAddStaff, usePauseStaff, useRemoveStaff, useResendInvite, useResumeStaff, useSalesStaff,
  useSalesTeamSettings, useSaveSalesTeamSettings, useUpdateStaff,
} from '../sales-team-queries';
import { useUIStore } from '@/store/ui';
import { useConfirm } from '@/components/ConfirmDialog';
import { Field, Modal } from '@/components/Modal';

// =============================================================================
// Sales team (build-docs/features/sales-team.md): the owner adds sales staff,
// sends their invite, pauses or removes them and sets the team rules. Staff
// sign in at /sales/login and never see this console. Works at 360 px wide:
// people are cards that stack, every button is at least 44 px tall.
// =============================================================================

export const LANGUAGES: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'ta', label: 'Tamil' }, { key: 'en', label: 'English' }, { key: 'hi', label: 'Hindi' },
  { key: 'te', label: 'Telugu' }, { key: 'ml', label: 'Malayalam' }, { key: 'kn', label: 'Kannada' },
];
export const ACCEPT_MINUTES = [5, 10, 15, 20, 30, 45, 60] as const;

const ROLE_LABEL: Record<SalesRole, string> = { rep: 'Sales rep', manager: 'Sales manager' };
const STATUS_LABEL: Record<SalesStaffMember['status'], string> = {
  invited: 'Invite sent', active: 'Active', paused: 'Paused', removed: 'Removed',
};
export const statusLabel = (m: Pick<SalesStaffMember, 'status'>) => STATUS_LABEL[m.status];

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const fmt = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : 'Never');
const languageNames = (keys: string[]) => keys.map((k) => LANGUAGES.find((l) => l.key === k)?.label ?? k).join(', ');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the remove dialog says: where the open work goes. */
export function removalMessage(m: Pick<SalesStaffMember, 'name'>, p: SalesStaffRemoval): string {
  const work = [plural(p.leadsMoved, 'open lead'), plural(p.tasksMoved, 'open task'), plural(p.meetingsMoved, 'scheduled meeting')].join(', ');
  const where = p.movedToId ? `go to ${p.movedToName ?? 'the sales manager'}` : 'go back to Unassigned (there is no other sales manager)';
  return `${m.name} is signed out at once and cannot sign in again. Their ${work} ${where}. Paid and lost deals stay credited to them.`;
}

/** First problem with the Add person form, or null. */
export function staffFormProblem(f: { name: string; email: string }): string | null {
  if (f.name.trim().length < 2) return 'Enter the name';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return 'Enter a valid email';
  return null;
}

const TAP: CSSProperties = { minHeight: 44 };
const errText = (e: unknown, fallback: string) => (e as Error)?.message || fallback;

export function SalesTeamView() {
  const [showRemoved, setShowRemoved] = useState(false);
  const { data: staff, isLoading, isError, error, refetch } = useSalesStaff(showRemoved);
  const [adding, setAdding] = useState(false);
  const [shareLink, setShareLink] = useState<{ name: string; link: string } | null>(null);
  const people = staff ?? [];
  const current = people.filter((m) => m.status !== 'removed');

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Leads &amp; sales · Sales team</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h1 className="display-md">Sales team{staff ? ` · ${current.length}` : ''}</h1>
          <button type="button" className="btn btn-primary" style={TAP} onClick={() => setAdding(true)}>Add person</button>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 680, lineHeight: 1.55 }}>
          Sales staff sign in at difai.in/sales/login with two-step login. A rep sees only the leads given to them;
          a manager sees the whole team and assigns work. Neither can open this console, cases or customer data.
        </p>
      </header>

      <TeamSettingsCard />

      <section aria-label="People" className="col" style={{ gap: 12 }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, ...TAP }}>
          <input type="checkbox" checked={showRemoved} onChange={(e) => setShowRemoved(e.target.checked)} style={{ width: 20, height: 20 }} />
          Show removed people
        </label>
        {isLoading ? (
          <div className="card" style={{ padding: 24 }}><Skeleton height={120} /></div>
        ) : isError ? (
          <div role="alert" className="card" style={{ padding: 24 }}>
            <p style={{ marginBottom: 12 }}>Couldn’t load the sales team. {(error as Error)?.message}</p>
            <button type="button" className="btn btn-sm" style={TAP} onClick={() => void refetch()}>Try again</button>
          </div>
        ) : !people.length ? (
          <div className="card" style={{ padding: 24 }}>
            <p style={{ marginBottom: 12 }}>No sales staff yet. Add your first person: they get an email to set a password.</p>
            <button type="button" className="btn btn-primary" style={TAP} onClick={() => setAdding(true)}>Add person</button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
            {people.map((m) => <StaffCard key={m.id} m={m} onLink={(link) => setShareLink({ name: m.name, link })} />)}
          </div>
        )}
      </section>

      <AddPersonModal open={adding} onClose={() => setAdding(false)} onLink={(name, link) => setShareLink({ name, link })} />
      <InviteLinkModal value={shareLink} onClose={() => setShareLink(null)} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 20, fontWeight: 600 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}

export function StaffCard({ m, onLink }: { m: SalesStaffMember; onLink: (link: string) => void }) {
  const update = useUpdateStaff();
  const invite = useResendInvite();
  const pause = usePauseStaff();
  const resume = useResumeStaff();
  const remove = useRemoveStaff();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const busy = update.isPending || invite.isPending || pause.isPending || resume.isPending || remove.isPending;
  const removed = m.status === 'removed';
  const fail = (fallback: string) => (err: unknown) => showToast({ type: 'vermillion', text: errText(err, fallback) });

  const sendInvite = () => invite.mutate(m.id, {
    onSuccess: (r) => {
      if (r.invite?.link) onLink(r.invite.link);
      else showToast({ type: 'cobalt', text: `New invite emailed to ${m.email}` });
    },
    onError: fail('Couldn’t send the invite'),
  });

  const changeRole = async () => {
    const to: SalesRole = m.role === 'rep' ? 'manager' : 'rep';
    const ok = await confirm({
      title: `Make ${m.name} a ${ROLE_LABEL[to].toLowerCase()}?`,
      message: to === 'manager'
        ? 'A manager sees every lead and meeting of the team, assigns work and gets the team alerts.'
        : 'A rep sees only the leads, meetings and tasks given to them.',
      confirmLabel: `Make ${ROLE_LABEL[to].toLowerCase()}`,
    });
    if (!ok) return;
    update.mutate({ id: m.id, patch: { role: to } }, {
      onSuccess: () => showToast({ type: 'cobalt', text: `${m.name} is now a ${ROLE_LABEL[to].toLowerCase()}` }),
      onError: fail('Couldn’t change the role'),
    });
  };

  const togglePause = async () => {
    if (m.status === 'paused') {
      resume.mutate(m.id, { onSuccess: () => showToast({ type: 'cobalt', text: `${m.name} can sign in again` }), onError: fail('Couldn’t resume') });
      return;
    }
    const ok = await confirm({
      title: `Pause ${m.name}?`,
      message: 'They are signed out at once and cannot sign in until you resume them. Their leads stay with them.',
      confirmLabel: 'Pause',
    });
    if (!ok) return;
    pause.mutate(m.id, { onSuccess: () => showToast({ type: 'cobalt', text: `${m.name} is paused` }), onError: fail('Couldn’t pause') });
  };

  const doRemove = async () => {
    let preview: SalesStaffRemoval;
    try {
      preview = await salesTeamApi.removal(m.id);
    } catch (err) {
      fail('Couldn’t check their open work')(err);
      return;
    }
    const ok = await confirm({
      title: `Remove ${m.name} from the sales team?`,
      message: removalMessage(m, preview),
      confirmLabel: 'Remove',
      danger: true,
    });
    if (!ok) return;
    remove.mutate(m.id, {
      onSuccess: (r) => showToast({ type: 'cobalt', text: `${m.name} removed. ${plural(r.leadsMoved, 'lead')} moved.` }),
      onError: fail('Couldn’t remove'),
    });
  };

  return (
    <article className="card" aria-label={m.name} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{m.name}</div>
          <div className="mono" style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{m.email}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <span className="badge">{ROLE_LABEL[m.role]}</span>
          <span className="badge">{statusLabel(m)}</span>
        </div>
      </div>

      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 13, margin: 0 }}>
        {m.phone && (<><dt className="muted">Phone</dt><dd style={{ margin: 0 }}>{m.phone}</dd></>)}
        {m.city && (<><dt className="muted">City</dt><dd style={{ margin: 0 }}>{m.city}</dd></>)}
        {m.languages.length > 0 && (<><dt className="muted">Languages</dt><dd style={{ margin: 0 }}>{languageNames(m.languages)}</dd></>)}
        <dt className="muted">Two-step login</dt><dd style={{ margin: 0 }}>{m.mfaEnrolled ? 'On' : <strong>Not set up yet</strong>}</dd>
        <dt className="muted">{m.status === 'invited' ? 'Invited' : 'Last seen'}</dt>
        <dd style={{ margin: 0 }}>{m.status === 'invited' ? fmt(m.invitedAt) : fmt(m.lastSeenAt)}</dd>
      </dl>

      {!removed && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
          <Stat label="Open leads" value={m.openLeads} />
          <Stat label="To accept" value={m.pendingAccept} />
          <Stat label="Meetings today" value={m.meetingsToday} />
        </div>
      )}

      {!removed && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, ...TAP }}>
          <input
            type="checkbox"
            checked={m.available}
            disabled={busy || m.status === 'paused'}
            onChange={(e) => update.mutate({ id: m.id, patch: { available: e.target.checked } }, { onError: fail('Couldn’t change') })}
            style={{ width: 20, height: 20 }}
          />
          Takes new leads and demo slots
        </label>
      )}

      {!removed && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {m.status !== 'paused' && (
            <button type="button" className="btn btn-sm" style={TAP} disabled={busy} onClick={sendInvite}>
              {m.status === 'invited' ? 'Resend invite' : 'Send password link'}
            </button>
          )}
          <button type="button" className="btn btn-sm" style={TAP} disabled={busy} onClick={() => { void changeRole(); }}>
            {m.role === 'rep' ? 'Make manager' : 'Make rep'}
          </button>
          <button type="button" className="btn btn-sm" style={TAP} disabled={busy} onClick={() => { void togglePause(); }}>
            {m.status === 'paused' ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="btn btn-sm" style={TAP} disabled={busy} onClick={() => { void doRemove(); }}>
            Remove
          </button>
        </div>
      )}
    </article>
  );
}

export function TeamSettingsCard() {
  const { data, isLoading } = useSalesTeamSettings();
  const save = useSaveSalesTeamSettings();
  const showToast = useUIStore((s) => s.showToast);
  const [draft, setDraft] = useState<SalesTeamSettings | null>(null);
  useEffect(() => { if (data) setDraft(data); }, [data]);
  const value = draft ?? data ?? null;
  const dirty = !!data && !!draft && (draft.roundRobin !== data.roundRobin || draft.acceptMinutes !== data.acceptMinutes
    || draft.matchCityLanguage !== data.matchCityLanguage || draft.morningEmail !== data.morningEmail);
  const toggle = (key: 'matchCityLanguage' | 'morningEmail', title: string, help: string) => value && (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, ...TAP }}>
      <input
        type="checkbox"
        checked={value[key] !== false}
        onChange={(e) => setDraft({ ...value, [key]: e.target.checked })}
        style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }}
      />
      <span><strong>{title}</strong><span className="muted" style={{ display: 'block' }}>{help}</span></span>
    </label>
  );

  return (
    <section className="card" aria-label="Team rules" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Team rules</h2>
      {isLoading || !value ? <Skeleton height={60} /> : (
        <>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 13, ...TAP }}>
            <input
              type="checkbox"
              checked={value.roundRobin}
              onChange={(e) => setDraft({ ...value, roundRobin: e.target.checked })}
              style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }}
            />
            <span>
              <strong>Round-robin</strong>
              <span className="muted" style={{ display: 'block' }}>
                New unassigned leads (sign-ups, demo bookings, WhatsApp) go to the next available rep in turn.
                Off: they wait in Unassigned for a manager.
              </span>
            </span>
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
            <span><strong>Time to accept a lead</strong> <span className="muted">(working minutes, 10:00 to 19:00 Mon to Sat)</span></span>
            <select
              className="input"
              value={value.acceptMinutes}
              onChange={(e) => setDraft({ ...value, acceptMinutes: Number(e.target.value) })}
              style={{ ...TAP, maxWidth: 220 }}
            >
              {ACCEPT_MINUTES.map((n) => <option key={n} value={n}>{n} minutes</option>)}
            </select>
            <span className="muted">Not accepted in time: the lead goes back to the manager.</span>
          </label>
          {toggle('matchCityLanguage', 'Match city and language',
            'Round-robin and demo bookings pick a rep in the lead’s city who speaks their language first, then anyone free.')}
          {toggle('morningEmail', 'Morning email at 8:30',
            'Mon to Sat: each person gets their day (meetings, tasks, deals to accept); managers also get the team’s numbers. People can turn it off for themselves.')}
          <div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={TAP}
              disabled={!dirty || save.isPending}
              onClick={() => draft && save.mutate(draft, {
                onSuccess: () => showToast({ type: 'cobalt', text: 'Team rules saved' }),
                onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Couldn’t save') }),
              })}
            >
              {save.isPending ? 'Saving…' : 'Save rules'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

const EMPTY = { name: '', email: '', role: 'rep' as SalesRole, phone: '', city: '', languages: [] as string[] };

function AddPersonModal({ open, onClose, onLink }: { open: boolean; onClose: () => void; onLink: (name: string, link: string) => void }) {
  const add = useAddStaff();
  const showToast = useUIStore((s) => s.showToast);
  const [f, setF] = useState(EMPTY);
  const [touched, setTouched] = useState(false);
  const problem = staffFormProblem(f);

  const close = () => { setF(EMPTY); setTouched(false); add.reset(); onClose(); };
  const toggleLanguage = (key: string) => setF((s) => ({
    ...s, languages: s.languages.includes(key) ? s.languages.filter((k) => k !== key) : [...s.languages, key],
  }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (problem) return;
    const input: SalesStaffInput = {
      name: f.name.trim(), email: f.email.trim(), role: f.role,
      phone: f.phone.trim() || null, city: f.city.trim() || null, languages: f.languages,
    };
    add.mutate(input, {
      onSuccess: (m) => {
        if (m.invite?.link) onLink(m.name, m.invite.link);
        else showToast({ type: 'cobalt', text: `Invite emailed to ${m.email}` });
        close();
      },
    });
  };

  const addError = add.isError
    ? ((add.error as { response?: { data?: { code?: string } } })?.response?.data?.code === 'email_in_use'
      ? 'This email is already used by a DifAi account. Use another email.'
      : errText(add.error, 'Couldn’t add this person'))
    : null;

  return (
    <Modal
      open={open}
      onClose={close}
      eyebrow="Leads & sales · Sales team"
      title="Add a person"
      description="They get an email to set their password (the link works once, for 48 hours), then sign in at difai.in/sales/login."
      width={520}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" className="btn" style={TAP} onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" style={TAP} disabled={add.isPending}>
            {add.isPending ? 'Adding…' : 'Add and send invite'}
          </button>
        </>
      )}
    >
      <Field label="Name" required error={touched && problem === 'Enter the name' ? problem : undefined}>
        <input className="input" style={TAP} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="Work email" required hint="Not used by any other DifAi account." error={touched && problem === 'Enter a valid email' ? problem : undefined}>
        <input className="input" style={TAP} type="email" inputMode="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="Role" required>
        <div role="radiogroup" aria-label="Role" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(['rep', 'manager'] as const).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={f.role === r}
              className={`btn btn-sm${f.role === r ? ' btn-primary' : ''}`}
              style={TAP}
              onClick={() => setF({ ...f, role: r })}
            >
              {ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Phone" hint="For the team only; customers never see it.">
        <input className="input" style={TAP} type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="City" hint="In-person demos only where they live.">
        <input className="input" style={TAP} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} autoComplete="off" />
      </Field>
      <Field label="Languages">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {LANGUAGES.map((l) => (
            <button
              key={l.key}
              type="button"
              aria-pressed={f.languages.includes(l.key)}
              className={`btn btn-sm${f.languages.includes(l.key) ? ' btn-primary' : ''}`}
              style={TAP}
              onClick={() => toggleLanguage(l.key)}
            >
              {l.label}
            </button>
          ))}
        </div>
      </Field>
      {addError && <p role="alert" className="body-sm" style={{ marginTop: 8 }}><strong>{addError}</strong></p>}
    </Modal>
  );
}

/** No email server: the owner copies the one-use link and sends it themselves. */
function InviteLinkModal({ value, onClose }: { value: { name: string; link: string } | null; onClose: () => void }) {
  const showToast = useUIStore((s) => s.showToast);
  const copy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value.link);
      showToast({ type: 'cobalt', text: 'Link copied' });
    } catch {
      showToast({ type: 'vermillion', text: 'Couldn’t copy; select the link and copy it' });
    }
  };
  return (
    <Modal
      open={!!value}
      onClose={onClose}
      title="Send this link yourself"
      description={value ? `Email could not be sent. Send ${value.name} this link (works once, for 48 hours). Only to them: it sets their password.` : undefined}
      width={520}
      footer={(
        <>
          <button type="button" className="btn" style={TAP} onClick={onClose}>Done</button>
          <button type="button" className="btn btn-primary" style={TAP} onClick={() => { void copy(); }}>Copy link</button>
        </>
      )}
    >
      <input className="input mono" readOnly value={value?.link ?? ''} onFocus={(e) => e.target.select()} style={{ ...TAP, width: '100%', fontSize: 12 }} aria-label="Invite link" />
    </Modal>
  );
}
