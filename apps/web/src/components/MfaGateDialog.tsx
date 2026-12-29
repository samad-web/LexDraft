import { useState, type FormEvent } from 'react';
import { Modal } from './Modal';
import { MfaEnrollmentModal } from './MfaEnrollmentModal';
import { useUIStore } from '@/store/ui';
import { useMfaVerify } from '@/hooks/useMfa';

/**
 * Opens when an admin route answers 403 (review item 18; the api client sets
 * `mfaGate`):
 *  - 'verify': the account has two-step login but this session has not
 *    entered a code yet. Ask for the code from the authenticator app (or a
 *    backup code); the new token unlocks admin features.
 *  - 'setup': the 14 days to set it up are over. Go straight to set-up.
 * Mounted once in the app shell and once in the /admin console.
 */
export function MfaGateDialog() {
  const gate = useUIStore((s) => s.mfaGate);
  const setGate = useUIStore((s) => s.setMfaGate);
  const close = () => setGate(null);

  if (gate === 'setup') return <MfaEnrollmentModal open onClose={close} intro="setup_required" />;
  if (gate === 'verify') return <VerifyDialog onClose={close} />;
  return null;
}

function VerifyDialog({ onClose }: { onClose: () => void }) {
  const verify = useMfaVerify();
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const ready = useBackup ? code.replace(/[^0-9a-z]/gi, '').length === 16 : code.length === 6;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready || verify.isPending) return;
    verify.mutate({ code: code.trim() });
  };

  return (
    <Modal
      open
      onClose={onClose}
      eyebrow="TWO-STEP LOGIN"
      title={useBackup ? 'Enter a backup code' : 'Enter the code from your authenticator app'}
      description="Admin features need a code from your authenticator app once each time you sign in."
      width={440}
      onSubmit={submit}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label className="label" htmlFor="mfa-gate-code">
            {useBackup ? 'Backup code' : 'Code from your authenticator app'}
          </label>
          <input
            id="mfa-gate-code"
            className="input mono"
            inputMode={useBackup ? 'text' : 'numeric'}
            autoComplete="one-time-code"
            maxLength={useBackup ? 19 : 6}
            placeholder={useBackup ? 'XXXX-XXXX-XXXX-XXXX' : '000000'}
            value={code}
            onChange={(e) => setCode(useBackup ? e.target.value.replace(/\s/g, '') : e.target.value.replace(/[^0-9]/g, ''))}
            autoFocus
            style={{ fontSize: useBackup ? 18 : 24, letterSpacing: useBackup ? '0.1em' : '0.4em', textAlign: 'center' }}
          />
        </div>
        {verify.isError && (
          <div role="alert" className="fm-error">
            <span className="fm-error-mark" aria-hidden>!</span>
            <span>{(verify.error as Error | null)?.message ?? 'That code is not right. Try again.'}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => { setUseBackup((v) => !v); setCode(''); }}
          >
            {useBackup ? 'Use the authenticator app instead' : 'Use a backup code instead'}
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>Not now</button>
            <button type="submit" className="btn btn-primary" disabled={!ready || verify.isPending}>
              {verify.isPending ? 'Checking…' : 'Continue'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
