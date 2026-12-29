import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/auth';

// iPhone app (iPhone check 2026-12-30): Terms, Privacy, Refunds, Contact and
// Delete account open outside the app frame with only the DifAi logo on top,
// so there was no visible way back. App.tsx puts this bar above them in the
// iPhone app only; the website is unchanged. It lives outside LegalView.tsx so
// the legal text (and its PDF hash) is untouched.

const LEGAL_PATHS = ['/privacy', '/terms', '/refund-policy', '/contact', '/delete-account', '/legal'];

/** The signed-out legal pages that get the bar. */
export function isLegalPath(path: string): boolean {
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return LEGAL_PATHS.includes(p);
}

/** Back: the previous screen when there is one (sign-in, Settings), else the app (signed in) or sign-in. */
export function legalBackTarget(hasHistory: boolean, signedIn: boolean): -1 | '/app/more' | '/auth' {
  if (hasHistory) return -1;
  return signedIn ? '/app/more' : '/auth';
}

export function LegalBackBar() {
  const navigate = useNavigate();
  const signedIn = useAuthStore((s) => !!s.user);
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    const to = legalBackTarget(idx > 0, signedIn);
    if (to === -1) navigate(-1);
    else navigate(to, { replace: true });
  };
  return (
    <nav className="legal-ios-bar" aria-label="Back">
      <button type="button" className="ios-navbar-back" onClick={goBack} aria-label="Back">
        <svg width="13" height="21" viewBox="0 0 13 21" aria-hidden className="ios-navbar-chevron">
          <path d="M11 1.75 2.25 10.5 11 19.25" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="ios-navbar-back-label">Back</span>
      </button>
    </nav>
  );
}
