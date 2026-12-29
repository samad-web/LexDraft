import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import type { SalesSetPasswordInput } from '@lexdraft/types';
import { api } from '@/lib/api';
import { passwordProblem, PASSWORD_RULE } from '@/lib/password';
import { errorText } from '../api';

/** Where the invite (or reset) link lands: choose a password, then sign in. */
export function SalesSetPasswordView() {
  useEffect(() => { document.title = 'Set your password · DifAi Sales'; }, []);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [touched, setTouched] = useState(false);
  const set = useMutation({
    mutationFn: (body: SalesSetPasswordInput) => api.post<{ email?: string }>('/auth/sales/set-password', body),
  });

  const problem = passwordProblem(password);
  const mismatch = again.length > 0 && again !== password;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!token || problem || again !== password) return;
    set.mutate({ token, password }, {
      onSuccess: (r) => {
        const q = new URLSearchParams({ set: '1' });
        const email = r && typeof r === 'object' ? r.email : undefined;
        if (email) q.set('email', email);
        navigate(`/sales/login?${q.toString()}`, { replace: true });
      },
    });
  };

  return (
    <div className="sl-app">
      <div className="sl-auth">
        <form className="card sl-auth-card" onSubmit={submit} aria-label="Set your password">
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>DifAi Sales</div>
            <h1>Set your password</h1>
            <p className="body-sm" style={{ margin: '6px 0 0' }}>You will use it with your email to sign in.</p>
          </div>
          {!token ? (
            <div role="alert" className="sl-error">This link is not complete. Open the link from your email again, or ask your manager for a new one.</div>
          ) : (
            <>
              <div className="sl-field">
                <label htmlFor="sales-new-password">New password <span className="hint">{PASSWORD_RULE}</span></label>
                <input id="sales-new-password" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
                  value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => setTouched(true)}
                  aria-invalid={touched && !!problem} aria-describedby={touched && problem ? 'sales-new-password-err' : undefined} autoFocus />
                {touched && problem && password && <div id="sales-new-password-err" className="sl-field-error" role="alert">{problem}</div>}
              </div>
              <div className="sl-field">
                <label htmlFor="sales-new-password-2">Type it again</label>
                <input id="sales-new-password-2" className="input" type="password" autoComplete="new-password" required
                  value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch} />
                {mismatch && <div className="sl-field-error" role="alert">The two passwords are not the same.</div>}
              </div>
              {set.isError && <div role="alert" className="sl-error" data-tone="danger">{errorText(set.error, 'This link has expired. Ask your manager for a new one.')}</div>}
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={set.isPending || !!problem || again !== password}>
                {set.isPending ? 'Saving…' : 'Set password'}
              </button>
            </>
          )}
          <p className="body-xs" style={{ margin: 0 }}><Link to="/sales/login">Back to sign in</Link></p>
        </form>
      </div>
    </div>
  );
}
