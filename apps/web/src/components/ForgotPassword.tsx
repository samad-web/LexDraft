import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from '@lexdraft/ui';
import { useForgotPassword, useResetPassword } from '@/hooks/useAuth';
import { LogoMark } from '@/components/brand/Logo';
import { passwordProblem, PASSWORD_RULE } from '@/lib/password';

const RESEND_SECONDS = 60;

// Forgot password (features/forgot-password-email.md): email -> one-time link
// (30 min) -> /auth/reset?token=… -> new password. The server answers the same
// for any email, so this screen never says whether an account exists.
export function ForgotPassword({ email: startEmail, token, onBack }: {
  email: string; token: string | null; onBack: (email: string) => void;
}) {
  const forgot = useForgotPassword();
  const reset = useResetPassword();
  const [email, setEmail] = useState(startEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [pwTouched, setPwTouched] = useState(false);
  const pwProblem = pwTouched ? passwordProblem(password) : null;

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = (e?: FormEvent) => {
    e?.preventDefault();
    const to = email.trim();
    if (!to || wait > 0) return;
    forgot.mutate({ email: to }, { onSuccess: () => { setSentTo(to); setWait(RESEND_SECONDS); } });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setPwTouched(true);
    if (!token || passwordProblem(password)) return;
    reset.mutate({ token, password });
  };
  const goBack = () => onBack(email.trim());

  const head = (sub: string) => (
    <div className="auth-signin-head">
      <span className="auth-signin-mark"><LogoMark size={44} title="" /></span>
      <h1 className="auth-title auth-title--long">Reset password</h1>
      <p className="auth-signin-sub">{sub}</p>
    </div>
  );
  const foot = (
    <p className="auth-signin-foot">
      No email? Write to <a className="auth-link" href="mailto:support@sirahdigital.in?subject=Forgot%20password">support@sirahdigital.in</a>
      {' · '}
      <button type="button" className="auth-link" onClick={goBack}>Back to sign in</button>
    </p>
  );

  if (reset.isSuccess) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {head('Your password is changed. Sign in with the new password.')}
        <div className="auth-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-primary btn-lg btn-pill auth-submit" onClick={goBack}>Sign in</button>
        </div>
      </div>
    );
  }

  // Opened from the emailed link: choose the new password.
  if (token) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {head('Choose a new password for your DifAi account.')}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label className="auth-field">
            <Icon name="key" size={16} />
            <input
              type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="New password" aria-label="New password"
              required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => setPwTouched(true)}
              aria-invalid={!!pwProblem} aria-describedby="reset-pw-rule"
            />
            <button type="button" className="auth-eye" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'}>
              <Icon name={show ? 'eyeOff' : 'eye'} size={16} />
            </button>
          </label>
          <span id="reset-pw-rule" role={pwProblem ? 'alert' : undefined} className={pwProblem ? 'auth-field-error' : 'auth-signin-sub'} style={{ fontSize: 12 }}>
            {PASSWORD_RULE}.
          </span>
          {reset.isError && <span role="alert" className="auth-field-error">{reset.error.message}</span>}
          <div className="auth-actions" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-lg btn-pill auth-submit" disabled={reset.isPending || !password}>
              {reset.isPending ? 'Saving…' : 'Save password'}
            </button>
          </div>
        </form>
        {foot}
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {head(sentTo
        ? `If ${sentTo} has a DifAi account, we sent a reset link to it. Check your inbox and spam folder; the link works for 30 minutes.`
        : 'Enter the email you sign in with. We email you a link to choose a new password.')}
      <form onSubmit={send} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <label className="auth-field">
          <Icon name="mail" size={16} />
          <input
            type="email" inputMode="email" autoComplete="username" placeholder="Email" aria-label="Email"
            required autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {forgot.isError && <span role="alert" className="auth-field-error">{forgot.error.message}</span>}
        <div className="auth-actions" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary btn-lg btn-pill auth-submit" disabled={forgot.isPending || !email.trim() || wait > 0}>
            {forgot.isPending ? 'Sending…' : wait > 0 ? `Send again in ${wait}s` : sentTo ? 'Send again' : 'Send link'}
          </button>
        </div>
      </form>
      {foot}
    </div>
  );
}
