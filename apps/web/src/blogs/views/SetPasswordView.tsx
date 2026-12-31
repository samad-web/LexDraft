import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { blogsApi, errorText } from '../api';
import { PasswordField } from '../parts';

export const MIN_PASSWORD = 12;
export const passwordProblem = (pw: string) => (pw.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters. You have ${pw.length}.` : null);

/** /blogs/set-password#token=...: where the invite link opens. After the #, so no server or log ever sees it. */
export function SetPasswordView() {
  useEffect(() => { document.title = 'Choose a password · DifAi Blogs'; }, []);
  const { hash } = useLocation();
  const navigate = useNavigate();
  const token = new URLSearchParams(hash.slice(1)).get('token') ?? '';
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [tried, setTried] = useState(false);
  const save = useMutation({ mutationFn: blogsApi.setPassword, onSuccess: () => navigate('/blogs/login?set=1', { replace: true }) });
  const problem = passwordProblem(password);
  const different = again !== password;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!problem && !different && !save.isPending) save.mutate({ token, password });
  };

  return (
    <div className="bm-app"><main className="bm-auth">
      <form className="bm-card bm-auth-card" onSubmit={submit} noValidate aria-label="Choose a password">
        <div><span className="bm-header-brand">DifAi Blogs</span><h1>Choose a password</h1></div>
        {!token ? (
          <div role="alert" className="bm-error">This link is not complete. Open the whole link again, or ask for a new one.</div>
        ) : (
          <>
            <p>You will use it with your email to sign in to DifAi Blogs.</p>
            <PasswordField id="blogs-new" label="New password" hint={`At least ${MIN_PASSWORD} characters. A few words together are easy to remember.`} autoComplete="new-password" maxLength={72}
              value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={(tried && !!problem) || undefined} />
            {tried && problem && <div role="alert" className="bm-error">{problem}</div>}
            <PasswordField id="blogs-new-2" label="Same password again" autoComplete="new-password" maxLength={72}
              value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={(tried && different) || undefined} />
            {tried && !problem && different && <div role="alert" className="bm-error">The two passwords are not the same.</div>}
            {save.isError && <div role="alert" className="bm-error">{errorText(save.error, 'This link is too old or was used before. Ask for a new one.')}</div>}
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save password'}</button>
          </>
        )}
        <Link className="bm-back" to="/blogs/login">Go to sign in</Link>
      </form>
    </main></div>
  );
}
