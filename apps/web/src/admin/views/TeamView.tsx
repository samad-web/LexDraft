import { useState } from 'react';
import { Skeleton } from '@lexdraft/ui';
import type { AdminTeamMember } from '@lexdraft/types';
import { useGrantSuperadmin, useRevokeSuperadmin, useTeam } from '../queries';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { useConfirm } from '@/components/ConfirmDialog';
import { Field, Modal } from '@/components/Modal';
import { passwordProblem } from '@/lib/password';

// =============================================================================
// Team: who can open /admin (build-docs/features/admin-v3-team.md). Removing
// someone takes effect on their next request (the server re-checks access).
// =============================================================================

const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const fmt = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : 'Never');

export function TeamView() {
  const { data: team, isLoading, isError, error, refetch } = useTeam();
  const revoke = useRevokeSuperadmin();
  const me = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);

  const remove = async (m: AdminTeamMember) => {
    const ok = await confirm({
      title: `Remove ${m.name} from the admin team?`,
      message: `${m.email} will lose access to the admin console on their next click. Their DifAi account stays.`,
      confirmLabel: 'Remove access',
    });
    if (!ok) return;
    revoke.mutate(m.id, {
      onSuccess: () => showToast({ type: 'cobalt', text: `${m.name} can no longer open the admin console` }),
      onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t remove access' }),
    });
  };

  const onlyOne = (team?.length ?? 0) <= 1;

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Configuration · Team</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h1 className="display-md">Admin team{team ? ` · ${team.length}` : ''}</h1>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>Add superadmin</button>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 640, lineHeight: 1.55 }}>
          People who can open this console. You can’t remove yourself or the last superadmin.
        </p>
      </header>

      <section className="card" style={{ padding: 0 }}>
        {isLoading ? (
          <div style={{ padding: 24 }}><Skeleton height={120} /></div>
        ) : isError ? (
          <div role="alert" style={{ padding: 24 }}>
            <p style={{ marginBottom: 12 }}>Couldn’t load the team. {(error as Error)?.message}</p>
            <button type="button" className="btn btn-sm" onClick={() => void refetch()}>Try again</button>
          </div>
        ) : !team?.length ? (
          <p className="muted" style={{ padding: 24 }}>No superadmins yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr><th>Name</th><th>Login id</th><th>Added</th><th>Last seen</th><th>Two-step sign-in</th><th /></tr>
            </thead>
            <tbody>
              {team.map((m) => {
                const isMe = m.id === me?.id;
                return (
                  <tr key={m.id}>
                    <td style={{ fontWeight: 500 }}>
                      {m.name}{isMe && <span className="badge" style={{ marginLeft: 8 }}>You</span>}
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>{m.email}</td>
                    <td>{fmt(m.createdAt)}</td>
                    <td>{fmt(m.lastSeenAt)}</td>
                    <td>{m.mfaEnrolled ? 'On' : <strong>Off</strong>}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={isMe || onlyOne || revoke.isPending}
                        title={isMe ? 'You can’t remove yourself' : onlyOne ? 'The last superadmin can’t be removed' : undefined}
                        onClick={() => { void remove(m); }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <AddSuperadminModal open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}

function AddSuperadminModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const grant = useGrantSuperadmin();
  const showToast = useUIStore((s) => s.showToast);
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const [name, setName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [existingEmail, setExistingEmail] = useState('');

  const pwError = mode === 'new' && password ? passwordProblem(password) : null;
  const ready = mode === 'existing'
    ? existingEmail.trim().length >= 3
    : name.trim().length >= 2 && loginId.trim().length >= 3 && !!password && !pwError;

  const close = () => {
    setName(''); setLoginId(''); setPassword(''); setExistingEmail(''); setMode('new');
    grant.reset();
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    grant.mutate(
      mode === 'existing' ? { existingEmail: existingEmail.trim() } : { name: name.trim(), loginId: loginId.trim(), password },
      {
        onSuccess: (m) => { showToast({ type: 'cobalt', text: `${m.name} can now open the admin console` }); close(); },
      },
    );
  };

  return (
    <Modal
      open={open}
      onClose={close}
      eyebrow="Configuration · Team"
      title="Add a superadmin"
      description="A superadmin can see every firm and change plans, users and settings."
      width={520}
      onSubmit={submit}
      footer={(
        <>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!ready || grant.isPending}>
            {grant.isPending ? 'Adding…' : 'Add superadmin'}
          </button>
        </>
      )}
    >
      <div role="radiogroup" aria-label="Who to add" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {(['new', 'existing'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            className={`btn btn-sm${mode === m ? ' btn-primary' : ''}`}
            onClick={() => setMode(m)}
          >
            {m === 'new' ? 'New login' : 'Existing DifAi account'}
          </button>
        ))}
      </div>

      {mode === 'new' ? (
        <>
          <Field label="Name" required>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Login id" required hint="An email or a username. They sign in at /admin with it.">
            <input className="input" value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Password" required error={pwError ?? undefined}>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
        </>
      ) : (
        <Field label="Email of their DifAi account" required>
          <input className="input" type="email" value={existingEmail} onChange={(e) => setExistingEmail(e.target.value)} autoComplete="off" />
        </Field>
      )}

      {grant.isError && (
        <p role="alert" className="body-sm" style={{ color: 'var(--danger)', marginTop: 8 }}>
          {(grant.error as Error)?.message || 'Couldn’t add this superadmin'}
        </p>
      )}
    </Modal>
  );
}
