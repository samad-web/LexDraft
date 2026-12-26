import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Icon } from '@lexdraft/ui';
import {
  isGoogleSignupRequired,
  useApplySignIn,
  useGoogleSignIn,
  useGoogleSignupCheck,
  useSendSignupOtp,
  useVerifySignupOtp,
  type GoogleSignupRequired,
} from '@/hooks/useAuth';
import type { SignInResult } from '@/lib/auth-types';
import { googleSignInAvailable, GOOGLE_CLIENT_ID, isNativeApp, loadGoogleIdentity, nativeGoogleCredential } from '@/lib/google';
import { FOREIGN_NUMBER_MESSAGE, isIndianMobile, readIndianMobile, toE164India } from '@/lib/indian-phone';
import { CodeSentTo, CodeWait } from '@/components/CodeWait';

/** WhatsApp number field: fixed +91 prefix, 10 national digits only. */
function IndianMobileField({ id, value, foreign, onChange, autoFocus, required }: {
  id: string;
  value: string;
  foreign: boolean;
  onChange: (r: { digits: string; foreign: boolean }) => void;
  autoFocus?: boolean;
  required?: boolean;
}) {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="mono" aria-hidden="true">+91</span>
        <input
          id={id}
          className="input mono"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="98765 43210"
          value={value}
          onChange={(e) => onChange(readIndianMobile(e.target.value))}
          aria-invalid={foreign}
          autoFocus={autoFocus}
          required={required}
        />
      </div>
      {foreign && (
        <span role="alert" className="auth-field-error" style={{ marginTop: 6 }}>
          {FOREIGN_NUMBER_MESSAGE} Enter your 10-digit WhatsApp number.
        </span>
      )}
    </>
  );
}

// =============================================================================
// Google sign-in + WhatsApp number verification.
//
//   1. "Continue with Google" -> /auth/google
//        existing account -> onSignedIn (session already set, or MFA challenge)
//        new account      -> step 2
//   2. WhatsApp number -> 6-digit code sent over WhatsApp
//   3. Code verified   -> onVerified with a sign-up token that carries the
//                         verified number; the parent collects the profile
//                         and calls useGoogleSignUp.
// =============================================================================

export interface VerifiedGoogleSignup {
  signupToken: string;
  profile: GoogleSignupRequired['profile'];
  phone: string;
}

interface Props {
  onSignedIn: (resp: SignInResult) => void;
  onVerified: (v: VerifiedGoogleSignup) => void;
  /** Skip the Google step when the caller already has a sign-up token
   *  (e.g. the user pressed Google on the Sign in tab with a new account). */
  startWith?: GoogleSignupRequired | null;
  buttonText?: 'continue_with' | 'signup_with' | 'signin_with';
  /** Invitations addressed to one email: refuse any other Google account
   *  before the WhatsApp step, rather than failing at the very end. */
  expectedEmail?: string | null;
  /** Ask for the WhatsApp number before the Google button, and send the
   *  code as soon as Google confirms a new account (sign-up page). */
  phoneFirst?: boolean;
  /** Extra fields the parent needs before Google / sending the code (e.g. a
   *  password). The buttons stay disabled until true. */
  ready?: boolean;
  notReadyText?: string;
  /** Fields shown under the WhatsApp number, before Google (phoneFirst). */
  afterPhone?: ReactNode;
}

const noticeStyle: CSSProperties = {
  fontSize: 13,
  color: 'var(--text-primary)',
  background: 'var(--bg-surface-2)',
  border: '1px solid var(--border-strong)',
  borderRadius: 'var(--radius-md)',
  padding: '10px 12px',
};

export function GoogleWhatsAppVerify({ onSignedIn, onVerified, startWith, buttonText = 'continue_with', expectedEmail, phoneFirst, ready = true, notReadyText, afterPhone }: Props) {
  // Sign-up page (phoneFirst): check the Google account without starting a
  // session, so an existing account is announced rather than entered.
  const googleSignInDirect = useGoogleSignIn();
  const googleCheck = useGoogleSignupCheck();
  const googleSignIn = phoneFirst ? googleCheck : googleSignInDirect;
  const applySignIn = useApplySignIn();
  const [existing, setExisting] = useState<{ result: SignInResult; email: string } | null>(null);
  const sendOtp = useSendSignupOtp();
  const verifyOtp = useVerifySignupOtp();

  const [pending, setPending] = useState<GoogleSignupRequired | null>(startWith ?? null);
  // 10 national digits; the field shows a fixed +91 prefix.
  const [phone, setPhone] = useState('');
  const [phoneForeign, setPhoneForeign] = useState(false);
  const onPhone = (r: { digits: string; foreign: boolean }) => { setPhone(r.digits); setPhoneForeign(r.foreign); };
  const [challenge, setChallenge] = useState<{ id: string; phone: string; expiresAt: string; resendAfterSeconds: number; sentAt: number; emailedTo?: string | null; whatsappSent?: boolean } | null>(null);
  const [code, setCode] = useState('');
  const [wrongAccount, setWrongAccount] = useState<string | null>(null);

  useEffect(() => {
    if (startWith) setPending(startWith);
  }, [startWith]);

  const handleCredential = (credential: string) => {
    googleSignIn.mutate(
      { credential },
      {
        onSuccess: (r) => {
          if (!isGoogleSignupRequired(r)) {
            if (phoneFirst) {
              const email = 'user' in r ? r.user.email : '';
              setExisting({ result: r, email });
              return;
            }
            onSignedIn(r);
            return;
          }
          if (expectedEmail && r.profile.email.toLowerCase() !== expectedEmail.toLowerCase()) {
            setWrongAccount(`This invitation is for ${expectedEmail}. You chose ${r.profile.email} - continue with the Google account for ${expectedEmail}.`);
            return;
          }
          setWrongAccount(null);
          setPending(r);
          if (phoneFirst && phoneLooksValid) sendCode(r.signupToken);
        },
      },
    );
  };

  const phoneLooksValid = isIndianMobile(phone);

  const sendCode = (signupToken: string) => {
    if (!isIndianMobile(phone)) return;
    sendOtp.mutate(
      { signupToken, phone: toE164India(phone) },
      {
        onSuccess: (r) => {
          // A resend keeps what was typed: the first code still works if it arrives late.
          setChallenge({ id: r.challengeId, phone: r.phone, expiresAt: r.expiresAt, resendAfterSeconds: r.resendAfterSeconds, sentAt: Date.now(), emailedTo: r.emailedTo, whatsappSent: r.whatsappSent });
        },
      },
    );
  };

  const handleSend = (e?: FormEvent) => {
    e?.preventDefault();
    if (pending) sendCode(pending.signupToken);
  };

  const handleVerify = (e: FormEvent) => {
    e.preventDefault();
    if (!pending || !challenge) return;
    verifyOtp.mutate(
      { signupToken: pending.signupToken, challengeId: challenge.id, code },
      { onSuccess: (r) => onVerified({ signupToken: r.signupToken, profile: pending.profile, phone: r.phone }) },
    );
  };

  // ---- Google account already has an account (sign-up page) ---------------
  if (existing) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="alert" style={noticeStyle}>
          {existing.email ? <strong className="mono">{existing.email}</strong> : 'This Google account'} already has a DifAi
          account, so no new account was created. Sign in to it, or choose a different Google account to create a new one.
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block btn-lg"
          onClick={() => { applySignIn(existing.result); onSignedIn(existing.result); }}
        >
          Sign in to this account
        </button>
        <button type="button" className="btn btn-block" onClick={() => { setExisting(null); googleCheck.reset(); }}>
          Use a different Google account
        </button>
      </div>
    );
  }

  // ---- Step 1: Google ------------------------------------------------------
  if (!pending) {
    if (!googleSignInAvailable()) {
      return (
        <div style={noticeStyle} role="status">
          Google sign-in is not configured.
        </div>
      );
    }
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {phoneFirst && (
          <div>
            <label className="label required" htmlFor="wa-phone-first">
              WhatsApp number
              <span className="hint">We&rsquo;ll send a 6-digit code</span>
            </label>
            <IndianMobileField id="wa-phone-first" value={phone} foreign={phoneForeign} onChange={onPhone} autoFocus />
          </div>
        )}
        {phoneFirst && afterPhone}
        {phoneFirst && (!phoneLooksValid || !ready) ? (
          <button type="button" className="btn btn-primary btn-block btn-lg" disabled style={{ opacity: 0.4 }}>
            {notReadyText ?? 'Enter your WhatsApp number to continue'}
          </button>
        ) : (
          <GoogleButton onCredential={handleCredential} text={buttonText} />
        )}
        {sendOtp.isPending && (
          <p className="body-sm muted" style={{ textAlign: 'center' }}>Sending your code on WhatsApp…</p>
        )}
        {googleSignIn.isPending && (
          <p className="body-sm muted" style={{ textAlign: 'center' }}>Checking your Google account…</p>
        )}
        {googleSignIn.isError && (
          <div role="alert" style={noticeStyle}>{googleSignIn.error.message}</div>
        )}
        {wrongAccount && <div role="alert" style={noticeStyle}>{wrongAccount}</div>}
      </div>
    );
  }

  const who = (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 12px',
        border: '1px solid var(--border-default)',
        borderRadius: 'var(--radius-md)',
      }}
    >
      <Icon name="check" size={14} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>{pending.profile.name}</div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {pending.profile.email}
        </div>
      </div>
    </div>
  );

  // ---- Step 2: WhatsApp number ---------------------------------------------
  if (!challenge) {
    return (
      <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {who}
        <div>
          <label className="label required" htmlFor="wa-phone">
            WhatsApp number
            <span className="hint">We&rsquo;ll send a 6-digit code</span>
          </label>
          <IndianMobileField id="wa-phone" value={phone} foreign={phoneForeign} onChange={onPhone} required autoFocus />
        </div>
        {afterPhone}
        {sendOtp.isError && <div role="alert" style={noticeStyle}>{sendOtp.error.message}</div>}
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={sendOtp.isPending || !isIndianMobile(phone) || !ready}>
          {sendOtp.isPending ? 'Sending…' : 'Send code on WhatsApp'}
        </button>
      </form>
    );
  }

  // ---- Step 3: code --------------------------------------------------------
  return (
    <form onSubmit={handleVerify} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {who}
      <p className="body-sm" style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
        <CodeSentTo phone={challenge.phone} emailedTo={challenge.emailedTo} whatsappSent={challenge.whatsappSent} strongStyle={{ color: 'var(--text-primary)' }} />
      </p>
      <div>
        <label className="label required" htmlFor="wa-code">Verification code</label>
        <input
          id="wa-code"
          className="input mono"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          required
          autoFocus
          style={{ letterSpacing: '0.3em', fontSize: 18 }}
        />
      </div>
      {verifyOtp.isError && <div role="alert" style={noticeStyle}>{verifyOtp.error.message}</div>}
      <CodeWait
        expiresAt={challenge.expiresAt}
        resendAfterSeconds={challenge.resendAfterSeconds}
        sentAt={challenge.sentAt}
        onResend={() => handleSend()}
        resending={sendOtp.isPending}
        challengeId={challenge.id}
        emailedTo={challenge.emailedTo}
        whatsappSent={challenge.whatsappSent}
      />
      {sendOtp.isError && <div role="alert" style={noticeStyle}>{sendOtp.error.message}</div>}
      <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={verifyOtp.isPending || code.length !== 6}>
        {verifyOtp.isPending ? 'Verifying…' : 'Verify'}
      </button>
      <div className="row" style={{ justifyContent: 'flex-start', gap: 8 }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setChallenge(null); verifyOtp.reset(); }}>
          Change number
        </button>
      </div>
    </form>
  );
}

const NATIVE_LABEL = {
  continue_with: 'Continue with Google',
  signup_with: 'Sign up with Google',
  signin_with: 'Sign in with Google',
} as const;

/** Browser: Google's own rendered button (required by Google's branding
 *  rules). Android app: a native-picker button. */
type GoogleButtonProps = {
  onCredential: (credential: string) => void;
  text?: 'continue_with' | 'signup_with' | 'signin_with';
  /** 'pill' = the sign-in page's round button. */
  shape?: 'rectangular' | 'pill';
  /** Pre-selects this account in Google's account chooser (web). */
  loginHint?: string;
  /** Fixed button width in px (web); default fills the container. */
  width?: number;
  /** Web: 'outline' = white secondary button (sign-in page), default black. */
  theme?: 'filled_black' | 'outline';
  /** Web: 'center' = logo + text centred together ("Continue with Google" pill). */
  logoAlignment?: 'left' | 'center';
};

export function GoogleButton(props: GoogleButtonProps) {
  return isNativeApp() ? <NativeGoogleButton {...props} /> : <WebGoogleButton {...props} />;
}

function NativeGoogleButton({ onCredential, text = 'continue_with', shape }: GoogleButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      onCredential(await nativeGoogleCredential());
    } catch (err) {
      const msg = (err as Error)?.message ?? '';
      // Closing the account picker is not an error worth showing.
      if (!/cancel/i.test(msg)) setError(msg || 'Google sign-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <button type="button" className={`btn btn-primary btn-lg btn-block${shape === 'pill' ? ' btn-pill' : ''}`} onClick={start} disabled={busy}>
        <GoogleMark /> {busy ? 'Opening Google…' : NATIVE_LABEL[text]}
      </button>
      {error && <div role="alert" style={noticeStyle}>{error}</div>}
    </div>
  );
}

/** Google "G" mark, white disc so the brand colours sit on the black button. */
function GoogleMark() {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 22, height: 22, borderRadius: '50%', background: '#fff', marginRight: 8,
      }}
    >
      <svg width="14" height="14" viewBox="0 0 48 48">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
    </span>
  );
}

function WebGoogleButton({ onCredential, text = 'continue_with', shape = 'rectangular', loginHint, width, theme = 'filled_black', logoAlignment = 'left' }: GoogleButtonProps) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadGoogleIdentity()
      .then((gsi) => {
        if (cancelled || !ref.current) return;
        gsi.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (r) => cb.current(r.credential),
          ux_mode: 'popup',
          ...(loginHint ? { login_hint: loginHint } : {}),
        });
        ref.current.replaceChildren();
        gsi.renderButton(ref.current, {
          type: 'standard',
          theme,
          logo_alignment: logoAlignment,
          size: 'large',
          shape,
          text,
          width: width ?? Math.min(400, Math.max(200, ref.current.offsetWidth)),
        });
      })
      .catch((err: Error) => !cancelled && setLoadError(err.message));
    return () => { cancelled = true; };
  }, [text, shape, loginHint, width, theme, logoAlignment]);

  if (loadError) return <div role="alert" style={noticeStyle}>{loadError}</div>;
  // colorScheme: Google's button iframe is a light document; on a dark page a
  // mismatched color-scheme paints an opaque white box around it.
  // Fixed 44px slot: while loading (and when it swaps to "Continue as <name>")
  // Google's iframe briefly grows to ~80px; without a fixed height the card
  // grows, re-centres and visibly flickers (auth-card-flicker, 2026-11-18).
  return <div ref={ref} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 44, overflow: 'hidden', colorScheme: 'light' }} />;
}
