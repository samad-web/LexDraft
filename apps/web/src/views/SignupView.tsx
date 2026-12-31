import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { DemoBooker } from '@/components/demo/DemoBooker';
import { TermsAgree } from '@/components/TermsConsent';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useGoogleSignUp } from '@/hooks/useAuth';
import { Wordmark } from '@/components/brand/Logo';
import { useUIStore } from '@/store/ui';
import { isMfaChallenge, type SignInResult } from '@/lib/auth-types';
import { GoogleWhatsAppVerify, type VerifiedGoogleSignup } from '@/components/GoogleWhatsAppVerify';
import { DEMO_CALENDAR_EMBED_URL, DEMO_CALENDAR_URL } from '@/lib/demo-calendar';
import { trackEvent } from '@/lib/track';

/**
 * SignupView — the new landing-funnel destination at `/signup?intent=…`.
 *
 *   intent=demo  → DemoBookingScreen  (DifAi's own booker on the owner's Google
 *                                      Calendar; Google's booking page if not connected)
 *   intent=trial → SignupFormCard     (plan + payment at /onboarding, pricing v4)
 *   intent=paid  → AccountSignupForm  (same fields; lands on plan_status='active'
 *                                      so billing/checkout can flow later)
 *
 * Each path is a single-card form on a centred page so it feels like a
 * focused destination — not a sub-route hidden inside an auth toggle.
 */

type Intent = 'demo' | 'trial' | 'paid';

function parseIntent(raw: string | null): Intent {
  if (raw === 'demo' || raw === 'trial' || raw === 'paid') return raw;
  return 'trial';
}

export function SignupView(): JSX.Element {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const intent = parseIntent(params.get('intent'));

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg-base)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <header
        style={{
          padding: '24px 32px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <button
          type="button"
          onClick={() => navigate('/')}
          className="signup-home"
          style={{ all: 'unset', cursor: 'pointer', display: 'inline-flex' }}
          aria-label="DifAi home"
        >
          <Wordmark height={22} />
        </button>
        <button
          type="button"
          onClick={() => navigate('/auth')}
          className="btn btn-ghost"
        >
          Sign in
        </button>
      </header>

      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px 20px 96px',
        }}
      >
        <div className="signup-shell" style={{ width: '100%', maxWidth: intent === 'demo' ? 780 : 520 }}>
          {intent === 'demo'  && <DemoBookingScreen />}
          {intent === 'trial' && <SignupFormCard intent="trial" />}
          {intent === 'paid'  && <SignupFormCard intent="paid" />}
        </div>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Demo booking (intent=demo). Since 2026-12-27 DifAi's own booking form,
// laid out like NUSI's (owner: "this is how it should be"): number verified
// on WhatsApp, day strip and times from the demo hours (plus the owner's
// Google Calendar when connected). If the API can't serve it, the owner's
// Google booking page is embedded instead.
// ---------------------------------------------------------------------------

function DemoBookingScreen(): JSX.Element {
  const status = useQuery({
    queryKey: ['demo', 'status'],
    queryFn: () => api.get<{ enabled: boolean; minutes: number; meet?: boolean }>('/demo/status'),
    staleTime: 60_000,
    retry: 1,
  });
  const [failed, setFailed] = useState(false);
  const onUnavailable = useCallback(() => setFailed(true), []);
  if (status.isLoading) return <div aria-busy="true" style={{ minHeight: 600 }} />;
  if (status.data?.enabled && !failed) {
    return (
      <div>
        <div className="eyebrow" style={{ marginBottom: 8 }}>See DifAi</div>
        <h1 className="heading-xl" style={{ marginBottom: 8 }}>Book a guided demo</h1>
        <p className="lede" style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
          Tell us a little about your practice and pick a time. We&apos;ll walk you through drafting, your case diary and
          eCourts tracking, using a matter like yours.
        </p>
        <DemoBooker minutes={status.data.minutes} meet={!!status.data.meet} onUnavailable={onUnavailable} />
      </div>
    );
  }
  return <GoogleDemoBooking />;
}

function GoogleDemoBooking(): JSX.Element {
  // On a phone Google stacks the month above the time slots: give the frame
  // room for both so visitors don't scroll inside it.
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="eyebrow" style={{ marginBottom: 8 }}>See DifAi</div>
      <h1 className="heading-xl" style={{ marginBottom: 8 }}>Book a guided demo</h1>
      <p className="lede" style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
        Pick a slot that works for you. We&apos;ll walk you through the parts of DifAi that matter for your
        practice, live on Google Meet. The Meet link reaches your email as soon as you book.
      </p>
      <div className="card" style={{ padding: 0, overflow: 'hidden', background: '#fff' }}>
        <iframe
          src={DEMO_CALENDAR_EMBED_URL}
          title="Book a DifAi demo"
          loading="lazy"
          style={{ display: 'block', width: '100%', height: narrow ? 1180 : 820, border: 0 }}
        />
      </div>
      <p className="body-sm muted" style={{ marginTop: 14, textAlign: 'center' }}>
        Calendar not loading?{' '}
        <a href={DEMO_CALENDAR_URL} target="_blank" rel="noopener noreferrer">Open it in a new tab</a>.
      </p>
    </div>
  );
}

function useExistingAccountHandler(): (resp: SignInResult) => void {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  return (resp) => {
    if (isMfaChallenge(resp)) {
      showToast({ type: 'cobalt', text: 'You already have an account. Sign in to continue.' });
      navigate('/auth');
      return;
    }
    navigate(resp.user.isSuperadmin ? '/admin' : '/app/dashboard', { replace: true });
  };
}

// ---------------------------------------------------------------------------
// Trial / Paid signup (intent=trial | paid)
// ---------------------------------------------------------------------------

function SignupFormCard(props: { intent: 'trial' | 'paid' }): JSX.Element {
  const signUp = useGoogleSignUp();
  const showToast = useUIStore((s) => s.showToast);
  const navigate = useNavigate();
  const onSignedIn = useExistingAccountHandler();
  const [verified, setVerified] = useState<VerifiedGoogleSignup | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<'solo' | 'student' | 'group'>('solo');
  const [firm, setFirm] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Analytics funnel (admin-analytics.md): the sign-up form opened, once a session.
  useEffect(() => { trackEvent('signup_started'); }, []);

  const isTrial = props.intent === 'trial';
  const eyebrow = isTrial ? 'Plans from ₹699 + GST a month' : 'Create account';
  const headline = isTrial
    ? 'Start using DifAi'
    : 'Create your DifAi account';
  const subline = isTrial
    ? 'Create your account, then pick a plan: Advocate, Chambers or Firm. Every plan has the full app.'
    : 'Set up your account; billing kicks in on the next page.';
  const ctaLabel = 'Create account';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting || !verified || !agreedTerms) return;
    setIsSubmitting(true);
    try {
      await signUp.mutateAsync({
        signupToken: verified.signupToken,
        name: name.trim() || undefined,
        acceptTerms: true,
        role,
        firm: firm.trim() || undefined,
        intent: props.intent,
      });
      navigate('/app/dashboard', { replace: true });
    } catch (err) {
      showToast({ type: 'vermillion', text: (err as Error)?.message ?? 'Could not create your account.' });
      setIsSubmitting(false);
    }
  };

  return (
    <div>
      <div className="eyebrow" style={{ marginBottom: 8 }}>{eyebrow}</div>
      <h1 className="heading-xl" style={{ marginBottom: 8 }}>{headline}</h1>
      <p className="lede" style={{ color: 'var(--text-secondary)', marginBottom: 24 }}>
        {subline}
      </p>
      {!verified ? (
        <div className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p className="body-sm" style={{ color: 'var(--text-secondary)' }}>
            Agree to the Terms, continue with your Google account, then verify your WhatsApp number.
          </p>
          {/* Terms first (owner 2026-12-23): Google only appears once it is ticked. */}
          <TermsAgree checked={agreedTerms} onChange={setAgreedTerms} />
          {agreedTerms ? (
            <GoogleWhatsAppVerify
              buttonText="signup_with"
              onSignedIn={onSignedIn}
              onVerified={(v) => { setVerified(v); setName(v.profile.name); }}
            />
          ) : (
            <p className="body-sm" style={{ margin: 0, fontWeight: 600 }}>Tick the Terms box to continue.</p>
          )}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <VerifiedLine verified={verified} />
          <Labelled label="Your name *">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
          </Labelled>
          <Labelled label="Practice setup">
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {(['solo', 'student', 'group'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip ${role === r ? 'active' : ''}`}
                  onClick={() => setRole(r)}
                >
                  {r === 'solo' ? 'Solo advocate' : r === 'student' ? 'Law student' : 'Law firm'}
                </button>
              ))}
            </div>
          </Labelled>
          {role === 'group' && (
            <Labelled label="Practice or firm name">
              <input className="input" value={firm} onChange={(e) => setFirm(e.target.value)} placeholder="e.g. ABC & Associates" autoComplete="organization" />
            </Labelled>
          )}
          <div style={{ marginTop: 8 }}>
            <button type="submit" className="btn btn-primary btn-lg" disabled={isSubmitting || signUp.isPending || !agreedTerms}>
              {isSubmitting || signUp.isPending ? 'Creating…' : ctaLabel}
            </button>
          </div>
          <div className="body-xs muted" style={{ marginTop: 4 }}>
            {isTrial
              ? (role === 'group' ? 'Next, pick Chambers (up to 3 advocates) or Firm (up to 8).' : 'Next, pick a plan from ₹699 + GST a month.')
              : 'You can switch plans any time from Settings → Billing.'}
          </div>
        </form>
      )}
    </div>
  );
}

function VerifiedLine(props: { verified: VerifiedGoogleSignup }): JSX.Element {
  return (
    <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
      {props.verified.profile.email} · WhatsApp {props.verified.phone} verified
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

function Labelled(props: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="label">{props.label}</span>
      {props.children}
    </label>
  );
}

