/**
 * Pages that open without signing in. App.tsx renders these in its public
 * branch, for signed-out visitors and signed-in users alike, before any
 * sign-in, terms, AI-consent or onboarding gate.
 *
 * A path that has a <Route> in the public branch MUST be listed here, or a
 * signed-out visitor is sent to /auth and a signed-in user gets "no page".
 */
export function isPublicPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/signup') ||
    pathname.startsWith('/invite') ||
    // A co-counsel handover link (/co-counsel/accept/<token>). The person is
    // usually not on DifAi yet, so the page doubles as sign-up; a signed-in
    // user gets "Accept as <name>" there (fix 2026-12-30: this was missing,
    // so the link went to /auth, or to "no page" when signed in).
    pathname.startsWith('/co-counsel/accept/') ||
    pathname.startsWith('/survey') ||
    pathname.startsWith('/sign/') ||
    // A client opening a secure share link (/s#<token>) is never signed in
    // (fix 2026-12-29: /s was missing here, so it went to /auth).
    pathname === '/s' ||
    pathname === '/privacy' ||
    pathname === '/terms' ||
    pathname === '/refund-policy' ||
    pathname === '/contact' ||
    pathname === '/delete-account' ||
    pathname.startsWith('/legal')
  );
}
