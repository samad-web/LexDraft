import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { isMfaChallenge, type SignInResult } from '@/lib/auth-types';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { MfaChallengeStep } from '@/components/MfaChallengeStep';
import { errorText } from '../api';

/** POST /api/auth/sales/sign-in: same answers as /auth/sign-in (token, or the two-step code step). */
export const salesSignIn = (body: { email: string; password: string }) => api.post<SignInResult>('/auth/sales/sign-in', body);

/** What comes after the password: the code step, the authenticator set-up, or the dashboard. */
export function loginStep(r: SignInResult): 'code' | 'setup' | 'done' {
  if (isMfaChallenge(r)) return 'code';
  return r.mustEnrollMfa || r.mfaSetupRequired ? 'setup' : 'done';
}

export function useSalesSignIn() {
  const setSession = useAuthStore((s) => s.setSession);
  const qc = useQueryClient();
  return useMutation<SignInResult, Error, { email: string; password: string }>({
    mutationFn: salesSignIn,
    onSuccess: (r) => {
      if (isMfaChallenge(r)) return;
      qc.clear();
      setSession(r.user, r.token);
      // Staff must set up two-step login before the dashboard opens.
      useUIStore.getState().setMfaGate(loginStep(r) === 'setup' ? 'setup' : null);
    },
  });
}

/** /sales/login: email + password, then the code from the authenticator app. */
type Challenge = { challengeId: string; expiresAt: string };

export function SalesLoginView({ initialChallenge = null }: { initialChallenge?: Challenge | null } = {}) {
  useEffect(() => { document.title = 'Sign in · DifAi Sales'; }, []);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signIn = useSalesSignIn();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<Challenge | null>(initialChallenge);
  const passwordSet = params.get('set') === '1';
  // Why the last session ended: the owner turned the account off, or 12 hours passed.
  const endedBy = useAuthStore((st) => st.endedBy);
  const ended = params.get('reason') === 'account_inactive'
    ? 'Your DifAi Sales access has been turned off. Ask the owner if this is a mistake.'
    : endedBy === 'expired' ? 'Your session ended. Sign in again to continue.' : null;

  if (user && !challenge) return <Navigate to="/sales" replace />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    signIn.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (r) => {
          if (isMfaChallenge(r)) setChallenge({ challengeId: r.challengeId, expiresAt: r.expiresAt });
          else navigate('/sales', { replace: true });
        },
      },
    );
  };

  return (
    <div className="sl-app">
      <div className="sl-auth">
        <div className="card sl-auth-card">
          {challenge ? (
            <MfaChallengeStep
              challengeId={challenge.challengeId}
              expiresAt={challenge.expiresAt}
              onSuccess={() => { setChallenge(null); navigate('/sales', { replace: true }); }}
              onCancel={() => { setChallenge(null); setPassword(''); }}
            />
          ) : (
            <form onSubmit={submit} className="sl-stack" aria-label="Sign in to DifAi Sales">
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>DifAi Sales</div>
                <h1>Sign in</h1>
                <p className="body-sm" style={{ margin: '6px 0 0' }}>For the DifAi sales team.</p>
              </div>
              {passwordSet && <div role="status" className="sl-banner"><span>Password set. Sign in to continue.</span></div>}
              {!passwordSet && ended && <div role="status" className="sl-banner"><span>{ended}</span></div>}
              <div className="sl-field">
                <label htmlFor="sales-email">Email</label>
                <input id="sales-email" className="input" type="email" autoComplete="username" inputMode="email" required
                  value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!email} />
              </div>
              <div className="sl-field">
                <label htmlFor="sales-password">Password</label>
                <input id="sales-password" className="input" type="password" autoComplete="current-password" required
                  value={password} onChange={(e) => setPassword(e.target.value)} autoFocus={!!email} />
              </div>
              {signIn.isError && <div role="alert" className="sl-error" data-tone="danger">{errorText(signIn.error, 'Wrong email or password.')}</div>}
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={signIn.isPending || !email.trim() || !password}>
                {signIn.isPending ? 'Signing in…' : 'Sign in'}
              </button>
              <p className="body-xs" style={{ margin: 0 }}>
                Forgot your password? Ask your manager to send a new link. Not on the sales team? <Link to="/auth">Sign in to DifAi</Link>.
              </p>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
