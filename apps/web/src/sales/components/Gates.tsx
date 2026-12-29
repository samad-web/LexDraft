import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { MfaEnrollmentModal } from '@/components/MfaEnrollmentModal';
import { useMfaVerify } from '@/hooks/useMfa';
import { useSalesSignOut } from '../useSalesSignOut';
import { salesTeamKeys } from '../api';

// Full-page screens shown instead of the dashboard: two-step login to set up
// or to enter, and "no sales access".

function GateCard({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <div className="sl-app">
      <div className="sl-auth">
        <div className="card sl-auth-card" role="main">
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>{eyebrow}</div>
            <h1>{title}</h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** A signed-in account that is neither sales staff nor a superadmin. */
export function NoSalesAccess() {
  const signOut = useSalesSignOut();
  return (
    <GateCard eyebrow="DifAi Sales" title="No sales access">
      <p className="body-md" style={{ margin: 0 }}>
        This account is not on the DifAi sales team, so the sales dashboard is closed to it.
        Sign in with your sales account, or go back to DifAi.
      </p>
      <div className="sl-stack">
        <button type="button" className="btn btn-primary btn-block" onClick={() => void signOut()}>Sign in with a sales account</button>
        <Link to="/app/dashboard" className="btn btn-block no-underline">Back to DifAi</Link>
      </div>
    </GateCard>
  );
}

/** Staff have no grace period: the dashboard waits for the authenticator set-up. */
export function MfaSetupScreen({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(true);
  const signOut = useSalesSignOut();
  const qc = useQueryClient();
  const close = () => {
    setOpen(false);
    void qc.invalidateQueries({ queryKey: salesTeamKeys.root });
    onDone();
  };
  return (
    <GateCard eyebrow="Two-step login" title="Set up two-step login">
      <p className="body-md" style={{ margin: 0 }}>
        Sales accounts hold customer phone numbers, so every sign-in needs a code from an authenticator app
        (Google Authenticator, Microsoft Authenticator or Authy). It takes a minute.
      </p>
      <button type="button" className="btn btn-primary btn-block btn-lg" onClick={() => setOpen(true)}>Set up now</button>
      <button type="button" className="btn btn-ghost btn-block" onClick={() => void signOut()}>Sign out</button>
      <MfaEnrollmentModal open={open} onClose={close} />
    </GateCard>
  );
}

/** The account has two-step login but this session has no code yet. */
export function MfaVerifyScreen({ onDone }: { onDone: () => void }) {
  const verify = useMfaVerify();
  const signOut = useSalesSignOut();
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const ready = backup ? code.replace(/[^0-9a-z]/gi, '').length === 16 : code.length === 6;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    verify.mutate({ code: code.trim() }, { onSuccess: onDone });
  };
  return (
    <GateCard eyebrow="Two-step login" title="Enter your code">
      <form onSubmit={submit} className="sl-stack">
        <div className="sl-field">
          <label htmlFor="sales-mfa-code">{backup ? 'Backup code' : 'Code from your authenticator app'}</label>
          <input id="sales-mfa-code" className="input mono" inputMode={backup ? 'text' : 'numeric'} autoComplete="one-time-code"
            maxLength={backup ? 19 : 6} value={code} autoFocus
            onChange={(e) => setCode(backup ? e.target.value.replace(/\s/g, '') : e.target.value.replace(/\D/g, ''))}
            style={{ letterSpacing: backup ? '0.1em' : '0.4em', textAlign: 'center', fontSize: 22 }} />
        </div>
        {verify.isError && <div role="alert" className="sl-error" data-tone="danger">{(verify.error as Error).message || 'That code is not right. Try again.'}</div>}
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={!ready || verify.isPending}>
          {verify.isPending ? 'Checking…' : 'Continue'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => { setBackup((v) => !v); setCode(''); }}>
          {backup ? 'Use the authenticator app instead' : 'Use a backup code instead'}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => void signOut()}>Sign out</button>
      </form>
    </GateCard>
  );
}
