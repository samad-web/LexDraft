import { EdgeSwipe } from '@/components/shell/EdgeSwipe';
import { Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { CreditsLowBanner } from '@/components/CreditsLowBanner';
import { useEffect, useLayoutEffect, lazy, Suspense } from 'react';
import { clarityRoute } from '@/lib/clarity';
import { useTrack } from '@/lib/track';
import { isPublicPath } from '@/lib/public-paths';
import { GUEST_HOME, isGuestPath, notOnboardedRoute } from '@/lib/guest-mode';
import { GuestShell } from '@/components/co-counsel/GuestShell';
import { useGuestCases } from '@/hooks/useCoCounsel';
import { useQuery } from '@tanstack/react-query';
import { Capacitor } from '@capacitor/core';
import type { User } from '@lexdraft/types';
import { EmptyState } from '@lexdraft/ui';
import { api } from '@/lib/api';
import { Sidebar } from '@/components/shell/Sidebar';
import { Topbar } from '@/components/shell/Topbar';
import { MobileNav } from '@/components/shell/MobileNav';
import { IosNavBar } from '@/components/shell/IosNavBar';
import { MorePage } from '@/components/shell/MorePage';
import { isIOSUI } from '@/lib/ios-ui';
import { LegalBackBar, isLegalPath } from '@/components/shell/LegalBackBar';
import { Gate } from '@/components/Gate';
import { NativeAuthGate } from '@/components/NativeAuthGate';
import { FreePlanLocked } from '@/components/FreePlanLocked';
import { Toast } from '@/components/shell/Toast';
import { SectionTabs } from '@/components/shell/SectionTabs';
import { KeyboardShortcuts } from '@/components/KeyboardShortcuts';
import { OfflineBanner } from '@/components/OfflineBanner';
import { UpdateReadyBanner } from '@/components/UpdateReadyBanner';
import { AutoCourtSwitch, OfflineGate } from '@/components/OfflineGate';
import { OfflineSignInNote, SignInAgainBanner } from '@/components/SignInAgainBanner';
import { SharedDraftRoute } from '@/components/SharedDraftRoute';
import { AiRequestsBar } from '@/components/court/AiRequests';
import { SuperadminBanner } from '@/components/shell/SuperadminBanner';
import { CapExceededModal } from '@/components/CapExceededModal';
import { useAuthStore } from '@/store/auth';
import { AiConsentView, useAiConsentState } from '@/components/AiConsent';
import { useUIStore } from '@/store/ui';
import { uiFor, watchStackedTables } from '@/lib/chambers';
// Route-level views are code-split so heavy deps (pdf.js, mammoth, framer-motion)
// only download when the user actually navigates to a view that needs them. The
// app shell (Sidebar/Topbar/banners) stays eager. Named exports are unwrapped to
// a default via .then(...) so prop types are preserved through React.lazy.
import { PageLoader } from '@/components/PageLoader';
// Shown only on demand (Ctrl+K, terms update, superadmin console): kept out of the first download.
const CmdK = lazy(() => import('@/components/shell/CmdK').then((m) => ({ default: m.CmdK })));
const TermsConsentView = lazy(() => import('@/components/TermsConsent').then((m) => ({ default: m.TermsConsentView })));
const LandingView = lazy(() => import('@/views/LandingView').then((m) => ({ default: m.LandingView })));
const AuthView = lazy(() => import('@/views/AuthView').then((m) => ({ default: m.AuthView })));
const SignupView = lazy(() => import('@/views/SignupView').then((m) => ({ default: m.SignupView })));
const AppWelcomeView = lazy(() => import('@/views/AppWelcomeView').then((m) => ({ default: m.AppWelcomeView })));
const NativeSetupIncompleteView = lazy(() => import('@/views/AppWelcomeView').then((m) => ({ default: m.NativeSetupIncompleteView })));
const SurveyView = lazy(() => import('@/views/SurveyView').then((m) => ({ default: m.SurveyView })));
const PrivacyPolicyView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.PrivacyPolicyView })));
const DeleteAccountView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.DeleteAccountView })));
const TermsView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.TermsView })));
const LegalDocumentView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.LegalDocumentView })));
const ShareOpenView = lazy(() => import('@/views/ShareOpenView').then((m) => ({ default: m.ShareOpenView })));
const RefundPolicyView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.RefundPolicyView })));
const ContactView = lazy(() => import('@/views/LegalView').then((m) => ({ default: m.ContactView })));
const SurveyThanksView = lazy(() => import('@/views/SurveyThanksView').then((m) => ({ default: m.SurveyThanksView })));
const DashboardView = lazy(() => import('@/views/DashboardView').then((m) => ({ default: m.DashboardView })));
const CasesListView = lazy(() => import('@/views/CasesListView').then((m) => ({ default: m.CasesListView })));
const CaseDetailView = lazy(() => import('@/views/CaseDetailView').then((m) => ({ default: m.CaseDetailView })));
const DraftingView = lazy(() => import('@/views/DraftingView').then((m) => ({ default: m.DraftingView })));
const ReviewView = lazy(() => import('@/views/ReviewView').then((m) => ({ default: m.ReviewView })));
const ContractReviewView = lazy(() => import('@/views/ContractReviewView').then((m) => ({ default: m.ContractReviewView })));
const ReviewQueueView = lazy(() => import('@/views/ReviewQueueView').then((m) => ({ default: m.ReviewQueueView })));
const MockArgumentsView = lazy(() => import('@/views/MockArgumentsView').then((m) => ({ default: m.MockArgumentsView })));
const TitleReportsView = lazy(() => import('@/views/TitleReportsView').then((m) => ({ default: m.TitleReportsView })));
const TitleReportDetailView = lazy(() => import('@/views/TitleReportDetailView').then((m) => ({ default: m.TitleReportDetailView })));
const MatterIntelView = lazy(() => import('@/views/MatterIntelView').then((m) => ({ default: m.MatterIntelView })));
const TasksView = lazy(() => import('@/views/TasksView').then((m) => ({ default: m.TasksView })));
const DocumentsView = lazy(() => import('@/views/DocumentsView').then((m) => ({ default: m.DocumentsView })));
const ResearchView = lazy(() => import('@/views/ResearchView').then((m) => ({ default: m.ResearchView })));
const SettingsView = lazy(() => import('@/views/SettingsView').then((m) => ({ default: m.SettingsView })));
const BillingView = lazy(() => import('@/views/BillingView').then((m) => ({ default: m.BillingView })));
const OnboardingView = lazy(() => import('@/views/OnboardingView').then((m) => ({ default: m.OnboardingView })));
const CalendarView = lazy(() => import('@/views/CalendarView').then((m) => ({ default: m.CalendarView })));
const ClientsView = lazy(() => import('@/views/ClientsView').then((m) => ({ default: m.ClientsView })));
const ClientDetailView = lazy(() => import('@/views/ClientDetailView').then((m) => ({ default: m.ClientDetailView })));
const LeadsView = lazy(() => import('@/views/LeadsView').then((m) => ({ default: m.LeadsView })));
const ClausesView = lazy(() => import('@/views/ClausesView').then((m) => ({ default: m.ClausesView })));
const FormatsView = lazy(() => import('@/views/FormatsView').then((m) => ({ default: m.FormatsView })));
// my-notes (2026-12-29): the advocate's own notes, on a case or not yet.
const NotesView = lazy(() => import('@/views/NotesView').then((m) => ({ default: m.NotesView })));
const InvoicesView = lazy(() => import('@/views/InvoicesView').then((m) => ({ default: m.InvoicesView })));
const ExpensesView = lazy(() => import('@/views/ExpensesView').then((m) => ({ default: m.ExpensesView })));
const LimitationView = lazy(() => import('@/views/LimitationView').then((m) => ({ default: m.LimitationView })));
const DiaryView = lazy(() => import('@/views/DiaryView').then((m) => ({ default: m.DiaryView })));
const CauseListView = lazy(() => import('@/views/CauseListView').then((m) => ({ default: m.CauseListView })));
const EcourtsView = lazy(() => import('@/views/EcourtsView').then((m) => ({ default: m.EcourtsView })));
const EfilingView = lazy(() => import('@/views/EfilingView').then((m) => ({ default: m.EfilingView })));
const LandRecordsView = lazy(() => import('@/views/LandRecordsView').then((m) => ({ default: m.LandRecordsView })));
const ArchiveView = lazy(() => import('@/views/ArchiveView').then((m) => ({ default: m.ArchiveView })));
const PhysicalDocsView = lazy(() => import('@/views/PhysicalDocsView').then((m) => ({ default: m.PhysicalDocsView })));
const MembersView = lazy(() => import('@/views/MembersView').then((m) => ({ default: m.MembersView })));
const AnalyticsView = lazy(() => import('@/views/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const FirmDashboardView = lazy(() => import('@/views/FirmDashboardView').then((m) => ({ default: m.FirmDashboardView })));
const TeamChatView = lazy(() => import('@/views/TeamChatView').then((m) => ({ default: m.TeamChatView })));
const InviteAcceptView = lazy(() => import('@/views/InviteAcceptView').then((m) => ({ default: m.InviteAcceptView })));
const CoCounselAcceptView = lazy(() => import('@/views/CoCounselAcceptView').then((m) => ({ default: m.CoCounselAcceptView })));
const SignView = lazy(() => import('@/views/SignView').then((m) => ({ default: m.SignView })));
const ManageView = lazy(() => import('@/views/manage/ManageView').then((m) => ({ default: m.ManageView })));
const SanhitaView = lazy(() => import('@/views/SanhitaView').then((m) => ({ default: m.SanhitaView })));
const CalculatorsView = lazy(() => import('@/views/CalculatorsView').then((m) => ({ default: m.CalculatorsView })));
const CourtBoardView = lazy(() => import('@/views/CourtModeView').then((m) => ({ default: m.CourtBoardView })));
const CourtCaseView = lazy(() => import('@/views/CourtModeView').then((m) => ({ default: m.CourtCaseView })));
const BareActsView = lazy(() => import('@/views/BareActsView').then((m) => ({ default: m.BareActsView })));
const CoverageView = lazy(() => import('@/views/CoverageView').then((m) => ({ default: m.CoverageView })));
const GuestCasesListView = lazy(() => import('@/views/GuestCasesListView').then((m) => ({ default: m.GuestCasesListView })));
const GuestCaseDetailView = lazy(() => import('@/views/GuestCaseDetailView').then((m) => ({ default: m.GuestCaseDetailView })));
const PracticeAnalyticsView = lazy(() => import('@/views/PracticeAnalyticsView').then((m) => ({ default: m.PracticeAnalyticsView })));
const EngagementTemplatesView = lazy(() => import('@/views/EngagementTemplatesView').then((m) => ({ default: m.EngagementTemplatesView })));
import { MfaPromptBanner } from '@/components/MfaPromptBanner';
import { MfaGateDialog } from '@/components/MfaGateDialog';
import { FinishProfileBanner } from '@/components/FinishProfileBanner';
import { DeletionScheduledBanner } from '@/components/DeletionScheduledBanner';
import { TrialBanner } from '@/components/TrialBanner';
import { NotifyPrompt } from '@/components/NotifyPrompt';
import { useNativePush } from '@/hooks/useNativePush';
// DifAi Sales (/sales, sales-team.md): its own sign-in and dashboard, one chunk.
const SalesApp = lazy(() => import('@/sales/SalesApp').then((m) => ({ default: m.SalesApp })));
import { isSalesPath, salesRedirect } from '@/sales/routing';
// DifAi Blogs (/blogs, blog-manager.md): the blog manager app, its own accounts, one chunk.
const BlogsApp = lazy(() => import('@/blogs/BlogsApp').then((m) => ({ default: m.BlogsApp })));
import { isBlogsPath } from '@/blogs/routing';
const AdminShell = lazy(() => import('@/admin/AdminShell').then((m) => ({ default: m.AdminShell })));
const AdminLoginView = lazy(() => import('@/admin/AdminLoginView').then((m) => ({ default: m.AdminLoginView })));
const AdminDashboardView = lazy(() => import('@/admin/views/AdminDashboardView').then((m) => ({ default: m.AdminDashboardView })));
const AiUsageView = lazy(() => import('@/admin/views/AiUsageView').then((m) => ({ default: m.AiUsageView })));
const AdminFirmsView = lazy(() => import('@/admin/views/FirmsView').then((m) => ({ default: m.FirmsView })));
const AdminFirmDetailView = lazy(() => import('@/admin/views/FirmDetailView').then((m) => ({ default: m.FirmDetailView })));
const AdminUsersView = lazy(() => import('@/admin/views/UsersView').then((m) => ({ default: m.UsersView })));
const AuditLogView = lazy(() => import('@/admin/views/AuditLogView').then((m) => ({ default: m.AuditLogView })));
const TemplatesView = lazy(() => import('@/admin/views/TemplatesView').then((m) => ({ default: m.TemplatesView })));
const FreePlanView = lazy(() => import('@/admin/views/FreePlanView').then((m) => ({ default: m.FreePlanView })));
const FeatureSwitchesView = lazy(() => import('@/admin/views/FeatureSwitchesView').then((m) => ({ default: m.FeatureSwitchesView })));
const AdminBillingView = lazy(() => import('@/admin/views/BillingView').then((m) => ({ default: m.BillingView })));
const ComplimentaryView = lazy(() => import('@/admin/views/ComplimentaryView').then((m) => ({ default: m.ComplimentaryView })));
const ErrorLogView = lazy(() => import('@/admin/views/ErrorLogView').then((m) => ({ default: m.ErrorLogView })));
const TeamView = lazy(() => import('@/admin/views/TeamView').then((m) => ({ default: m.TeamView })));
const SalesBoardView = lazy(() => import('@/admin/views/sales/SalesBoardView').then((m) => ({ default: m.SalesBoardView })));
const SalesTasksView = lazy(() => import('@/admin/views/sales/SalesTasksView'));
const SalesLeadsView = lazy(() => import('@/admin/views/sales/SalesLeadsView'));
const AutomationsView = lazy(() => import('@/admin/views/sales/AutomationsView'));
const FlowsView = lazy(() => import('@/admin/views/sales/FlowsView'));
// @xyflow/react loads only with this page.
const FlowEditorView = lazy(() => import('@/admin/views/sales/FlowEditorView'));
const SalesTemplatesView = lazy(() => import('@/admin/views/sales/SalesTemplatesView'));
const WireflowView = lazy(() => import('@/admin/views/sales/WireflowView'));
const SalesTeamView = lazy(() => import('@/admin/views/SalesTeamView').then((m) => ({ default: m.SalesTeamView })));
const DemoRequestsView = lazy(() => import('@/admin/views/DemoRequestsView').then((m) => ({ default: m.DemoRequestsView })));
const AdminTrafficView = lazy(() => import('@/admin/views/TrafficView').then((m) => ({ default: m.TrafficView })));
const AdminLiveView = lazy(() => import('@/admin/views/LiveView').then((m) => ({ default: m.LiveView })));
import { ImpersonationBanner } from '@/admin/ImpersonationBanner';
import { ProductTour } from '@/components/tour/ProductTour';
import { ComingSoon } from '@/components/ComingSoon';
import { NeedsFeature } from '@/components/NeedsFeature';

// Catch-all for any /app/* URL that doesn't match a known route. Shows the
// unmatched path and a way back, instead of silently pretending the user
// asked for the dashboard (which hides typos like /app/drafting or
// /app/cause-list and makes broken links/bookmarks look like they "worked").
function NotFoundView() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <EmptyState
      icon="search"
      title="Page not found"
      // The iPhone app has no address bar: a raw path means nothing there.
      description={isIOSUI() ? 'This page doesn’t exist or has moved.' : <>There's no page at <code className="mono">{location.pathname}</code>.</>}
      action={
        <button type="button" className="btn btn-sm" onClick={() => navigate('/app/dashboard')}>
          {isIOSUI() ? 'Go to Home' : 'Back to Dashboard'}
        </button>
      }
    />
  );
}

export function App() {
  const user = useAuthStore((s) => s.user);
  const actAs = useAuthStore((s) => s.actAs);
  const signInAgain = useAuthStore((s) => s.signInAgain);
  const refreshUser = useAuthStore((s) => s.refreshUser);
  const location = useLocation();
  const navigate = useNavigate();
  const cmdK = useUIStore((s) => s.cmdK);
  const toggleCmdK = useUIStore((s) => s.toggleCmdK);
  // iPhone app shell (lib/ios-ui.ts): iOS nav bar, tab bar and More page.
  const ios = isIOSUI();
  const navType = useNavigationType();
  // iPhone app: a new screen slides in a little when pushed (styles/ios-app.css);
  // tab switches (replace) and back (pop, which the swipe gesture animates itself) don't.
  useLayoutEffect(() => {
    if (ios) document.documentElement.dataset.nav = navType === 'PUSH' ? 'push' : 'other';
  }, [ios, navType, location.key]);

  // Clarity records public screens only: stop it before a private screen
  // paints (layout effect, same commit as the route change). seo/clarity.mjs
  useLayoutEffect(() => {
    clarityRoute(location.pathname);
  }, [location.pathname]);
  useTrack(location.pathname); // first-party analytics: page views + signed-in heartbeat (admin-analytics.md)

  // Shared loading screens while a code-split route chunk downloads:
  // full-screen outside the app shell, content-column inside it.
  const pageFallback = <PageLoader full />;
  const contentFallback = <PageLoader />;

  // The "Chambers" design (styles/chambers.css) covers every screen except
  // the marketing landing page, which keeps its own look.
  useEffect(() => {
    document.documentElement.dataset.ui = uiFor(location.pathname);
  }, [location.pathname]);

  // Phones: tables read as stacked cards, so label each cell with its column.
  useEffect(() => watchStackedTables(), []);

  // Android app: phone notifications via Firebase once signed in (android-push.md).
  useNativePush(user?.id);

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        toggleCmdK(true);
      }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [toggleCmdK]);

  // Boot-refresh the cached User. Plan/role changes made server-side (e.g. an
  // admin promoted the firm to Practice) propagate without a re-login.
  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<User>('/me'),
    enabled: !!user && !signInAgain, // a sign-in that ran out: nothing to refresh until the next one
    staleTime: 60_000,
  });
  useEffect(() => {
    if (meQuery.data) refreshUser(meQuery.data);
  }, [meQuery.data, refreshUser]);

  // iPhone app: agree to the AI providers before anything else (App Store 5.1.2(i)).
  // Not asked while the sign-in has run out (no AI can run then, and Court Mode
  // must open), nor for sales staff (sales-team.md: no firm, no AI features).
  const aiConsent = useAiConsentState(user?.id, !user || !!user.isSuperadmin || !!actAs || signInAgain || !!user.salesRole);

  // Co-counsel guest mode (lib/guest-mode.ts): an account without a plan that
  // has matters shared with it opens only those matters.
  // Not before the Terms are agreed: the server answers 403 terms_required
  // until then, and the Terms screen comes first anyway.
  const sharedMatters = useGuestCases(!!user?.needsOnboarding && !user.needsTermsAcceptance && !user.isSuperadmin && !actAs && !user.salesRole);

  // Pages that open without signing in (lib/public-paths.ts). Every route in
  // the public branch below must be listed there.
  const isPublic = isPublicPath(location.pathname);

  // The client portal was removed (2026-11-16): old /portal links go home.
  const isPortalRoute = location.pathname.startsWith('/portal');

  const isAdminRoute = location.pathname.startsWith('/admin');

  if (isPortalRoute) return <Navigate to="/" replace />;

  // DifAi Blogs (blog-manager.md): above every gate, and before the sales
  // redirect. It has its own sign-in, whoever is signed in to DifAi here.
  if (isBlogsPath(location.pathname)) {
    return <><Suspense fallback={pageFallback}><BlogsApp /></Suspense><Toast /></>;
  }

  // DifAi Sales (sales-team.md): above the terms, AI consent and onboarding
  // gates (staff have no firm). Sales staff never leave /sales.
  const salesTo = salesRedirect(location.pathname, user);
  if (salesTo) return <Navigate to={salesTo} replace />;
  if (isSalesPath(location.pathname)) {
    return <><Suspense fallback={pageFallback}><SalesApp /></Suspense><Toast /></>;
  }

  if (isPublic) {
    return (
      <>
        {location.pathname.startsWith('/auth') && <OfflineSignInNote />}
        {ios && isLegalPath(location.pathname) && <LegalBackBar />}
        <Suspense fallback={pageFallback}>
          <Routes>
            {/* The marketing page is for the website; the Android app opens
                on its welcome screen (brand, then Sign in), or the dashboard
                when signed in. The app is sign-in only (Play payments policy,
                features/play-sign-in-only.md): /signup goes to the welcome. */}
            <Route
              path="/"
              element={Capacitor.isNativePlatform()
                ? (user ? <Navigate to="/app/dashboard" replace /> : <AppWelcomeView />)
                : <LandingView />}
            />
            {/* App: a signed-in user who goes Back to sign-in lands on the dashboard
                (decided when /auth opens, so a sign-in here can finish: NativeAuthGate). */}
            <Route path="/auth/*" element={<NativeAuthGate><AuthView /></NativeAuthGate>} />
            <Route path="/signup" element={Capacitor.isNativePlatform() ? <Navigate to="/" replace /> : <SignupView />} />
            <Route path="/invite/:token" element={<InviteAcceptView />} />
            <Route path="/co-counsel/accept/:token" element={<CoCounselAcceptView />} />
            <Route path="/sign/:token" element={<SignView />} />
            <Route path="/survey" element={<SurveyView />} />
            <Route path="/survey/thanks" element={<SurveyThanksView />} />
            {/* Linked from the Google Play listing; must load signed out. */}
            <Route path="/privacy" element={<PrivacyPolicyView />} />
            <Route path="/legal/privacy" element={<Navigate to="/privacy" replace />} />
            <Route path="/terms" element={<TermsView />} />
            {/* Terms + Privacy in one document; its PDF is public/legal/DifAi-Terms-and-Privacy.pdf. */}
            <Route path="/legal" element={<LegalDocumentView />} />
            <Route path="/s" element={<ShareOpenView />} />
            <Route path="/legal/terms" element={<Navigate to="/terms" replace />} />
            <Route path="/refund-policy" element={<RefundPolicyView />} />
            <Route path="/contact" element={<ContactView />} />
            <Route path="/delete-account" element={<DeleteAccountView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <Toast />
        {cmdK && <Suspense fallback={null}><CmdK /></Suspense>}
      </>
    );
  }

  if (!user) {
    // The superadmin console has its own username + password sign-in.
    if (isAdminRoute) return <><Suspense fallback={pageFallback}><AdminLoginView /></Suspense><Toast /></>;
    return <Navigate to="/auth" replace state={{ from: location }} />;
  }

  // Agree to the current Terms + Privacy version before anything else
  // (features/terms-consent.md). Disagree signs the user out.
  if (user.needsTermsAcceptance && !user.isSuperadmin && !actAs) {
    return <><Suspense fallback={pageFallback}><TermsConsentView /></Suspense><Toast /></>;
  }

  if (aiConsent === 'loading') return pageFallback;
  if (aiConsent === 'needed') return <><AiConsentView userId={user.id} /><Toast /></>;

  // New self-serve accounts pick a plan and set up the practice first.
  const onboarding = !!user.needsOnboarding && !user.isSuperadmin && !actAs;
  if (location.pathname.startsWith('/onboarding')) {
    // Back from paying (?checkout=…): practice + ID details next (owner 2026-12-25).
    if (!onboarding) return <Navigate to={/[?&]checkout=(paid|done)/.test(location.search) ? '/finish-profile?from=payment' : '/app/dashboard'} replace />;
    // Android app: no plan picker or payment, only a neutral notice. A
    // co-counsel guest there goes to their shared matters instead.
    if (Capacitor.isNativePlatform() && (sharedMatters.data?.length ?? 0) > 0) return <Navigate to={GUEST_HOME} replace />;
    return <><Suspense fallback={pageFallback}>{Capacitor.isNativePlatform() ? <NativeSetupIncompleteView /> : <OnboardingView />}</Suspense><Toast /></>;
  }
  // No plan yet (owner 2026-11-19, 2026-12-30): a co-counsel guest opens only
  // the matters shared with them (list + each matter) in a shell with nothing
  // else in it; any other page brings them back to the list. Anyone else
  // without a plan goes to plan selection, keeping ?checkout=… so a return
  // from Razorpay shows the right onboarding screen.
  if (onboarding) {
    if (sharedMatters.isLoading && !isGuestPath(location.pathname)) return pageFallback;
    const route = notOnboardedRoute(location.pathname, location.search, sharedMatters.data ? sharedMatters.data.length > 0 : null);
    if (route.kind === 'redirect') return <Navigate to={route.to} replace />;
    return (
      <>
        <GuestShell>
          <Suspense fallback={pageFallback}>
            <Routes>
              <Route path="/app/co-counsel" element={<GuestCasesListView />} />
              <Route path="/app/co-counsel/:caseId" element={<GuestCaseDetailView />} />
            </Routes>
          </Suspense>
        </GuestShell>
        <Toast />
      </>
    );
  }
  // After payment: practice + ID details (owner 2026-12-25). Full page, skippable.
  if (location.pathname === '/finish-profile') {
    if (user.isSuperadmin || actAs) return <Navigate to="/app/dashboard" replace />;
    return <><Suspense fallback={pageFallback}><OnboardingView mode="profile" /></Suspense><Toast /></>;
  }

  if (isAdminRoute) {
    if (!user.isSuperadmin) {
      return <Navigate to="/app/dashboard" replace />;
    }
    return (
      <>
        <Suspense fallback={pageFallback}>
          <Routes>
            <Route path="/admin" element={<AdminShell />}>
              <Route index element={<AdminDashboardView />} />
              <Route path="firms" element={<AdminFirmsView />} />
              <Route path="firms/:id" element={<AdminFirmDetailView />} />
              <Route path="users" element={<AdminUsersView />} />
              <Route path="free-plan" element={<FreePlanView />} />
              <Route path="switches" element={<FeatureSwitchesView />} />
              <Route path="billing" element={<AdminBillingView />} />
              <Route path="complimentary" element={<ComplimentaryView />} />
              <Route path="ai-usage" element={<AiUsageView />} />
              <Route path="audit" element={<AuditLogView />} />
              <Route path="templates" element={<TemplatesView />} />
              <Route path="errors" element={<ErrorLogView />} />
              <Route path="team" element={<TeamView />} />
              <Route path="sales-team" element={<SalesTeamView />} />
              <Route path="sales" element={<SalesBoardView />} />
              <Route path="sales/leads" element={<SalesLeadsView />} />
              <Route path="sales/tasks" element={<SalesTasksView />} />
              <Route path="sales/automations" element={<AutomationsView />} />
              <Route path="sales/flows" element={<FlowsView />} />
              <Route path="sales/flows/:id" element={<FlowEditorView />} />
              <Route path="sales/templates" element={<SalesTemplatesView />} />
              <Route path="sales/wireflow" element={<WireflowView />} />
              <Route path="demo-requests" element={<DemoRequestsView />} />
              <Route path="traffic" element={<AdminTrafficView />} />
              <Route path="live" element={<AdminLiveView />} />
            </Route>
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </Suspense>
        <Toast />
        {cmdK && <Suspense fallback={null}><CmdK /></Suspense>}
      </>
    );
  }

  return (
    <>
      <a href="#main-content" className="skip-link">Skip to content</a>
      <div className="app">
        <Sidebar />
        {/* iPhone app: no drawer handle or edge swipe (the swipe is iOS's back gesture). */}
        {!ios && <EdgeSwipe />}
        <div className="main">
          {/* iPhone app: the nav bar sits first, under the status bar; banners follow it. */}
          {ios && <IosNavBar />}
          {/* Banners sit over the content column, so the sidebar runs full height. */}
          <OfflineBanner />
          <SignInAgainBanner />
          <AutoCourtSwitch />
          <UpdateReadyBanner />
          <AiRequestsBar />
          <ImpersonationBanner />
          {user.isSuperadmin && !actAs && <SuperadminBanner />}
          <DeletionScheduledBanner />
          <TrialBanner />
          <NotifyPrompt variant="banner" />
          <CreditsLowBanner />
          <MfaPromptBanner />
          <MfaGateDialog />
          <FinishProfileBanner enabled={!actAs && !isAdminRoute} />
          {!ios && <Topbar />}
          <main className="content" id="main-content" tabIndex={-1} key={location.pathname}>
            <SectionTabs />
            <OfflineGate>
            <Suspense fallback={contentFallback}>
            <Routes>
              <Route path="/app" element={<Navigate to="/app/dashboard" replace />} />
              <Route path="/app/more" element={ios ? <MorePage /> : <Navigate to="/app/dashboard" replace />} />
              <Route path="/app/dashboard" element={<DashboardView onNav={(v) => navigate(`/app/${v}`)} />} />
              <Route path="/app/cases" element={<CasesListView onOpen={(c) => navigate(`/app/cases/${c.id}`)} />} />
              <Route path="/app/cases/:id" element={<CaseDetailView />} />
              <Route path="/app/draft" element={<SharedDraftRoute><DraftingView /></SharedDraftRoute>} />
              <Route path="/app/review/:id" element={<ReviewView />} />
              <Route path="/app/review" element={<ContractReviewView />} />
              <Route path="/app/review-queue" element={<ReviewQueueView />} />
              <Route path="/app/mock-arguments" element={<ComingSoon feature="Mock Arguments"><MockArgumentsView /></ComingSoon>} />
              <Route path="/app/title-reports" element={<ComingSoon feature="Title Reports"><TitleReportsView /></ComingSoon>} />
              <Route path="/app/title-reports/:id" element={<ComingSoon feature="Title Reports"><TitleReportDetailView /></ComingSoon>} />
              <Route path="/app/matter-intel"          element={<ComingSoon feature="Matter Intelligence" always><MatterIntelView /></ComingSoon>} />
              <Route path="/app/matter-intel/:caseId" element={<ComingSoon feature="Matter Intelligence" always><MatterIntelView /></ComingSoon>} />
              <Route path="/app/tasks" element={<TasksView />} />
              <Route path="/app/notes" element={<Gate feature="matter.notes.view" fallback={<p className="body-sm muted" style={{ padding: 24 }}>Notes are not turned on for your account. Ask the person who runs your firm's DifAi account.</p>}><NotesView /></Gate>} />
              <Route path="/app/documents" element={<DocumentsView />} />
              <Route path="/app/research" element={<ResearchView />} />
              <Route path="/app/settings" element={<SettingsView />} />
              <Route path="/app/billing" element={<BillingView />} />
              <Route path="/app/calendar"   element={<CalendarView />} />
              <Route path="/app/clients"     element={<ClientsView />} />
              <Route path="/app/clients/:id" element={<ClientDetailView />} />
              <Route path="/app/leads"      element={<LeadsView />} />
              <Route path="/app/clauses"    element={<ComingSoon feature="Clause Bank"><ClausesView /></ComingSoon>} />
              <Route path="/app/formats"    element={<Gate feature="drafting.ai" fallback={<FreePlanLocked feature="Formats" />}><FormatsView /></Gate>} />
              <Route path="/app/invoices"   element={<InvoicesView />} />
              <Route path="/app/expenses"   element={<ExpensesView />} />
              <Route path="/app/limitation" element={<Gate feature="limitation.use" fallback={<FreePlanLocked feature="The limitation tracker" />}><LimitationView /></Gate>} />
              <Route path="/app/diary"      element={<DiaryView />} />
              <Route path="/app/causelist"  element={<CauseListView />} />
              <Route path="/app/court" element={<CourtBoardView />} />
              <Route path="/app/court/acts" element={<BareActsView />} />
              <Route path="/app/court/:id" element={<CourtCaseView />} />
              <Route path="/app/ecourts"    element={<EcourtsView />} />
              <Route path="/app/efiling"    element={<ComingSoon feature="eFiling"><EfilingView /></ComingSoon>} />
              <Route path="/app/land-records" element={<LandRecordsView />} />
              {/* The stamp duty report now lives in the calculator (PDF download there). */}
              <Route path="/app/stamp"      element={<Navigate to="/app/calculators?tab=stamp-duty" replace />} />
              <Route path="/app/archive"    element={<ArchiveView />} />
              <Route path="/app/physical-docs" element={<PhysicalDocsView />} />
              {/* Plan / role pages: a plain "not part of your account" when opened by a link without access. */}
              <Route path="/app/firm"       element={<NeedsFeature feature="firm.dashboard.view" title="Firm Overview"><FirmDashboardView /></NeedsFeature>} />
              <Route path="/app/members"    element={<NeedsFeature feature="admin.users" title="Members"><MembersView /></NeedsFeature>} />
              <Route path="/app/manage"     element={<NeedsFeature feature="admin.users" title="Roles & Access"><ManageView /></NeedsFeature>} />
              <Route path="/app/team-chat"  element={<TeamChatView />} />
              <Route path="/app/analytics"  element={<AnalyticsView />} />
              <Route path="/app/sanhita"             element={<SanhitaView />} />
              <Route path="/app/calculators"         element={<CalculatorsView />} />
              <Route path="/app/coverage"            element={<NeedsFeature feature="coverage.requests" title="Coverage Board"><CoverageView /></NeedsFeature>} />
              <Route path="/app/co-counsel"          element={<GuestCasesListView />} />
              <Route path="/app/co-counsel/:caseId"  element={<GuestCaseDetailView />} />
              <Route path="/app/practice-analytics"  element={<NeedsFeature feature="practice.analytics" title="Workload & Profitability"><PracticeAnalyticsView /></NeedsFeature>} />
              <Route path="/app/engagement"          element={<NeedsFeature feature="engagement.letters" title="Engagement Letters"><EngagementTemplatesView /></NeedsFeature>} />
              {/* Older plan-status notifications point at /app/billing. */}
              <Route path="/app/billing" element={<Navigate to="/app/settings" replace />} />
              <Route path="*" element={<NotFoundView />} />
            </Routes>
            </Suspense>
            </OfflineGate>
          </main>
        </div>
        <MobileNav />
      </div>
      <Toast />
      <CapExceededModal />
      {cmdK && <Suspense fallback={null}><CmdK /></Suspense>}
      <KeyboardShortcuts />
      <ProductTour />
    </>
  );
}
