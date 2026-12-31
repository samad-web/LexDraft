import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BlogSignInStarted } from '@lexdraft/types';
import { blogsApi, blogsKeys, errorStatus, errorText } from '../api';
import { PasswordField } from '../parts';
import { useBlogMe } from '../queries';
import { afterSignIn } from '../routing';

/** The six digits of what was typed or pasted ("123 456" works). */
export const codeDigits = (v: string) => v.replace(/\D/g, '').slice(0, 6);

/** What to say when the password step fails. Never says whether the email exists. */
export function signInError(e: unknown): string {
  const s = errorStatus(e);
  if (s === 423 || s === 429) return 'Too many tries. Please wait 15 minutes and try again.';
  return errorText(e, 'Wrong email or password.');
}
/** What to say when the code step fails. */
export function codeError(e: unknown): string {
  const s = errorStatus(e);
  if (s === 429 || s === 410) return 'This code cannot be used any more. Ask for a new code.';
  return errorText(e, 'This code is wrong or too old. Check the newest email, or ask for a new code.');
}

/** /blogs/login: email and password, then the 6-digit code from the email. */
export function LoginView({ initialStep = null }: { initialStep?: BlogSignInStarted | null } = {}) {
  useEffect(() => { document.title = 'Sign in · DifAi Blogs'; }, []);
  const [params] = useSearchParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useBlogMe();
  const ended = !!qc.getQueryData(blogsKeys.ended);
  const target = afterSignIn((state as { from?: unknown } | null)?.from);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<BlogSignInStarted | null>(initialStep);
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  const start = useMutation({ mutationFn: blogsApi.signIn, onSuccess: (r) => { setStep(r); setCode(''); verify.reset(); } });
  const verify = useMutation({
    mutationFn: async (body: { challengeId: string; code: string }) => {
      await blogsApi.verify(body);
      const who = await blogsApi.me();
      if (!who) throw new Error('no cookie');
      return who;
    },
    onSuccess: (who) => {
      qc.setQueryData(blogsKeys.ended, false);
      qc.setQueryData(blogsKeys.me, who);
      navigate(target, { replace: true });
    },
  });

  useEffect(() => { if (step) codeRef.current?.focus(); }, [step]);

  if (me.data) return <Navigate to={target} replace />;

  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    if (!start.isPending && email.trim() && password) start.mutate({ email: email.trim(), password });
  };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    if (!verify.isPending && step && code.length === 6) { setResent(false); verify.mutate({ challengeId: step.challengeId, code }); }
  };
  const again = () => start.mutate({ email: email.trim(), password }, { onSuccess: () => setResent(true) });
  const back = () => { setStep(null); setCode(''); setPassword(''); setResent(false); verify.reset(); start.reset(); };

  return (
    <div className="bm-app"><main className="bm-auth">
      {step ? (
        <form className="bm-card bm-auth-card" onSubmit={submitCode} aria-label="Enter the code">
          <div><span className="bm-header-brand">DifAi Blogs</span><h1>Enter the code</h1></div>
          <p>We sent a 6-digit code to <strong className="bm-wrap">{step.emailHint}</strong>. It works for 10 minutes.</p>
          <div className="bm-field">
            <label htmlFor="blogs-code">6-digit code</label>
            <input ref={codeRef} id="blogs-code" className="input bm-code" inputMode="numeric" autoComplete="one-time-code" required
              value={code} onChange={(e) => setCode(codeDigits(e.target.value))} aria-invalid={verify.isError || undefined} aria-describedby={verify.isError ? 'blogs-code-err' : undefined} />
          </div>
          {verify.isError && (
            <div role="alert" id="blogs-code-err" className="bm-error">
              {verify.error.message === 'no cookie' ? 'The code was right, but this browser did not keep the sign-in. Allow cookies for this site and try again.' : codeError(verify.error)}
            </div>
          )}
          {start.isError && <div role="alert" className="bm-error">{signInError(start.error)}</div>}
          {resent && !verify.isError && !start.isPending && <div role="status" className="bm-banner"><span>A new code is on its way. Use the newest email.</span></div>}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={verify.isPending || code.length !== 6}>{verify.isPending ? 'Checking…' : 'Sign in'}</button>
          <div className="bm-actions">
            {password && <button type="button" className="btn" disabled={start.isPending} onClick={again}>{start.isPending ? 'Sending…' : 'Send a new code'}</button>}
            <button type="button" className="btn" onClick={back}>Start again</button>
          </div>
        </form>
      ) : (
        <form className="bm-card bm-auth-card" onSubmit={submitPassword} aria-label="Sign in to DifAi Blogs">
          <div><span className="bm-header-brand">DifAi Blogs</span><h1>Sign in</h1></div>
          <p>See what advocates do on the blogs, and answer them.</p>
          {params.get('set') === '1'
            ? <div role="status" className="bm-banner"><span>Your password is saved. Sign in to continue.</span></div>
            : ended && <div role="status" className="bm-banner"><span>Your session ended. Sign in again to continue.</span></div>}
          <div className="bm-field">
            <label htmlFor="blogs-email">Email</label>
            <input id="blogs-email" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <PasswordField id="blogs-password" label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          {start.isError && <div role="alert" className="bm-error">{signInError(start.error)}</div>}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={start.isPending || !email.trim() || !password}>{start.isPending ? 'Checking…' : 'Continue'}</button>
          <p className="bm-hint">This sign-in is only for DifAi Blogs. It is not your DifAi account. Forgot the password? Ask for a new link.</p>
        </form>
      )}
    </main></div>
  );
}
