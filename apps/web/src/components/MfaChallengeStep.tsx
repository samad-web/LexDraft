import { useEffect, useState, type FormEvent } from 'react';
import { useMfaVerifyChallenge } from '@/hooks/useMfa';

// ===========================================================================
// MfaChallengeStep - the code step of two-step login at sign-in.
//
// Every sign-in method (email + password, Google, the /admin console, and
// the phone apps) answers { mfaRequired, challengeId, expiresAt } when the
// account has two-step login. This screen trades the challenge + the code
// from the authenticator app (or a backup code) for the session.
// Used by AuthView and AdminLoginView.
// ===========================================================================

interface MfaChallengeStepProps {
  challengeId: string;
  expiresAt: string;
  onSuccess: (user: { isSuperadmin?: boolean }) => void;
  onCancel: () => void;
}

const BOX = {
  fontSize: 13,
  color: 'var(--danger)',
  background: 'var(--danger-bg)',
  border: '1px solid var(--danger)',
  borderRadius: 'var(--radius-md)',
  padding: '10px 12px',
} as const;

const LINK = {
  background: 'transparent',
  border: 0,
  color: 'var(--text-secondary)',
  fontSize: 12,
  cursor: 'pointer',
  padding: 0,
} as const;

export function MfaChallengeStep({ challengeId, expiresAt, onSuccess, onCancel }: MfaChallengeStepProps) {
  const verifyChallenge = useMfaVerifyChallenge();
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000)),
  );

  // Countdown to expiry; at zero the server refuses the challenge anyway.
  useEffect(() => {
    const id = window.setInterval(() => {
      const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) window.clearInterval(id);
    }, 1000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  const expired = secondsLeft === 0;
  // Authenticator codes are 6 digits; backup codes XXXX-XXXX-XXXX-XXXX
  // (typed with or without the dashes).
  const inputMax = useBackup ? 19 : 6;
  const canSubmit = !expired && (useBackup ? code.replace(/[^0-9a-z]/gi, '').length === 16 : code.length === 6);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit) return;
    verifyChallenge.mutate(
      { challengeId, code: code.trim() },
      { onSuccess: ({ user }) => onSuccess({ isSuperadmin: user.isSuperadmin }) },
    );
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const timeLabel = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div className="eyebrow" style={{ marginBottom: 4 }}>TWO-STEP LOGIN</div>
        <h2 className="display" style={{ fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em', margin: 0 }}>
          {useBackup ? 'Enter a backup code' : 'Enter the code from your authenticator app'}
        </h2>
        <p className="muted" style={{ fontSize: 13, marginTop: 6, color: 'var(--text-secondary)' }}>
          {useBackup
            ? 'Type one of the backup codes you saved when you set up two-step login. Each code works once.'
            : 'Open your authenticator app and type the 6-digit code it shows for DifAi.'}
        </p>
      </div>

      <div>
        <label className="label" htmlFor="mfa-challenge-code">
          {useBackup ? 'Backup code' : 'Code from your authenticator app'}
        </label>
        <input
          id="mfa-challenge-code"
          className="input mono"
          inputMode={useBackup ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          maxLength={inputMax}
          placeholder={useBackup ? 'XXXX-XXXX-XXXX-XXXX' : '000000'}
          value={code}
          onChange={(e) =>
            setCode(useBackup ? e.target.value.replace(/\s/g, '') : e.target.value.replace(/[^0-9]/g, ''))
          }
          autoFocus
          disabled={expired}
          style={{ fontSize: useBackup ? 18 : 24, letterSpacing: useBackup ? '0.1em' : '0.4em', textAlign: 'center' }}
        />
      </div>

      {!expired && (
        <div className="mono" style={{ fontSize: 11, color: 'var(--text-tertiary)', textAlign: 'center' }}>
          THIS STEP ENDS IN {timeLabel}
        </div>
      )}

      {expired && (
        <div role="alert" style={BOX}>
          This step has timed out. Please sign in again.
        </div>
      )}

      {verifyChallenge.isError && !expired && (
        <div role="alert" style={BOX}>
          {(verifyChallenge.error as Error | null)?.message ?? 'That code is not right. Try again.'}
        </div>
      )}

      <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={verifyChallenge.isPending || !canSubmit}>
        {expired ? 'Timed out - sign in again' : verifyChallenge.isPending ? 'Checking…' : 'Continue'}
      </button>

      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <button type="button" onClick={() => { setUseBackup((v) => !v); setCode(''); }} style={LINK}>
          {useBackup ? 'Use the authenticator app instead' : 'Use a backup code instead'}
        </button>
        <button type="button" onClick={onCancel} style={LINK}>
          Back to sign in
        </button>
      </div>
    </form>
  );
}
