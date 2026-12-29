import { Router } from 'express';
import { sendInvoicePdf } from './billing.routes';
import { subscriptionInvoiceService } from '../services/subscription-invoice.service';
import { invoiceWhatsappService } from '../services/invoice-whatsapp.service';
import { db } from '../db/client';
import { env } from '../env';
import { authRouter } from './auth.routes';
import { casesRouter } from './cases.routes';
import { caseNotesRouter } from './case-notes.routes';
import { idempotency } from '../middleware/idempotency';
import { hearingsRouter } from './hearings.routes';
import { tasksRouter } from './tasks.routes';
import { documentsRouter } from './documents.routes';
import { draftingRouter } from './drafting.routes';
import { draftTemplatesRouter } from './draft-templates.routes';
import { firmFormatsRouter } from './firm-formats.routes';
import { draftsRouter } from './drafts.routes';
import { reviewsRouter } from './reviews.routes';
import { presenceRouter } from './presence.routes';
import { calendarFeedRouter, publicCalendarRouter } from './calendar-feed.routes';
import { reviewRouter } from './review.routes';
import { mockArgumentsRouter } from './mock-arguments.routes';
import { titleReportsRouter } from './title-reports.routes';
import { matterIntelRouter } from './matter-intel.routes';
import { matterChatRouter } from './matter-chat.routes';
import { letterheadsRouter } from './letterheads.routes';
import { researchRouter } from './research.routes';
import { lawsRouter } from './laws.routes';
import { ecourtsRouter } from './ecourts.routes';
import { efilingRouter } from './efiling.routes';
import { efilingPortalEpayRouter } from './efiling-portal-epay.routes';
import { efilingPortalApplicationsRouter } from './efiling-portal-applications.routes';
import { efilingPortalPleadingsRouter } from './efiling-portal-pleadings.routes';
import { efilingPortalVakalatRouter } from './efiling-portal-vakalat.routes';
import { efilingPortalPortfolioRouter } from './efiling-portal-portfolio.routes';
import { efilingPortalCaseFilingRouter } from './efiling-portal-casefiling.routes';
import { efilingPortalSyncRouter } from './efiling-portal-sync.routes';
import { landRecordsRouter } from './land-records.routes';
import { judgesRouter } from './judges.routes';
import { dashboardRouter } from './dashboard.routes';
import { searchRouter } from './search.routes';
import { firmRouter } from './firm.routes';
import { invitationsRouter } from './invitations.routes';
import { webhooksRouter } from './webhooks.routes';
import { adminRouter } from './admin.routes';
import { demoRouter } from './demo.routes';
import { clausesRouter } from './clauses.routes';
import { clientsRouter } from './clients.routes';
import { leadsRouter } from './leads.routes';
import { invoicesRouter } from './invoices.routes';
import { expensesRouter } from './expenses.routes';
import { limitationsRouter } from './limitations.routes';
import { diaryRouter } from './diary.routes';
import { remindersRouter } from './reminders.routes';
import { diaryAssistantRouter } from './diary-assistant.routes';
import { archiveRouter } from './archive.routes';
import { physicalDocumentsRouter } from './physical-documents.routes';
import { analyticsRouter } from './analytics.routes';
import { meRouter } from './me.routes';
import { sessionRouter } from './session.routes';
import { handwritingRouter } from './handwriting.routes';
import { billingRouter } from './billing.routes';
import { creditsRouter } from './credits.routes';
import { onboardingRouter } from './onboarding.routes';
import { barVerificationRouter } from './bar-verification.routes';
import { notificationsRouter } from './notifications.routes';
import { teamChatRouter } from './team-chat.routes';
import { meMfaRouter } from './me-mfa.routes';
import { meDpdpRouter } from './me-dpdp.routes';
import { sanhitaRouter } from './sanhita.routes';
import { calculatorsRouter } from './calculators.routes';
import { conflictsRouter } from './conflicts.routes';
import { coverageRouter } from './coverage.routes';
import { coCounselRouter } from './co-counsel.routes';
import { esignRouter } from './esign.routes';
import { practiceAnalyticsRouter } from './practice-analytics.routes';
import { engagementRouter } from './engagement.routes';
import { caseloadHealthRouter } from './caseload-health.routes';
import { exportsRouter } from './exports.routes';
import { adminErrorsRouter } from './admin-errors.routes';
import { adminSalesRouter } from './admin-sales.routes';
import { adminAnalyticsRouter } from './admin-analytics.routes';
import { adminBillingRouter } from './admin-billing.routes';
import { adminComplimentaryRouter } from './admin-complimentary.routes';
import { adminCommandRouter } from './admin-command.routes';
import { adminLegalPackRouter } from './admin-legal-pack.routes';
import { adminSalesTeamRouter } from './admin-sales-team.routes';
import { salesRouter } from './sales.routes';
import { salesNotificationsRouter, salesStreamRouter } from './sales-alerts.routes';
import { surveyRouter } from './survey.routes';
import { surveyDraftRouter } from './survey-draft.routes';
import { calendarFeedLimiter, shareOpenLimiter, signUpLimiter, surveyDraftLimiter } from '../middleware/rateLimit';
import { publicShareRouter, shareLinksRouter } from './share-links.routes';
import { requireAuth, requireSalesAccess, requireSuperadmin } from '../middleware/auth';
import { requireActivePlan } from '../middleware/requireActivePlan';

export const apiRouter: Router = Router();

// Liveness - process is up. Cheap, no DB.
apiRouter.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

// Readiness - process is up AND can talk to its dependencies. Used by the
// orchestrator's readinessProbe so a pod with a broken DB connection is
// pulled out of the load balancer instead of serving 500s.
//
// `checks` carries HARD-FAIL dependencies (DB) that flip `ok`/503 - the thing
// the orchestrator acts on. `advisories` carries configuration gaps that are
// real but NOT fatal to serving traffic (e.g. SMTP unconfigured means emails
// silently log instead of sending - a real problem, but pulling the pod from
// the load balancer over it would be worse). Keep the two separate so a
// monitoring dashboard can alert on advisories without the orchestrator
// treating them as a liveness failure.
apiRouter.get('/ready', async (_req, res) => {
  const checks: Record<string, { ok: boolean; ms?: number; error?: string }> = {};
  const sql = db();
  if (!sql) {
    checks.db = { ok: false, error: 'DATABASE_URL not configured' };
  } else {
    const t0 = Date.now();
    try {
      await sql`select 1 as ok`;
      checks.db = { ok: true, ms: Date.now() - t0 };
    } catch (err) {
      checks.db = { ok: false, ms: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
    }
  }
  const ok = Object.values(checks).every((c) => c.ok);

  const advisories: Record<string, { ok: boolean; note: string }> = {};
  if (env.NODE_ENV === 'production' && !env.hasSmtp) {
    advisories.smtp = {
      ok: false,
      note: 'SMTP_HOST is blank - hearing reminders and other notices are logged only, not delivered.',
    };
  }

  res.status(ok ? 200 : 503).json({ ok, ts: new Date().toISOString(), checks, advisories });
});

// Public.
apiRouter.use('/auth', authRouter);
// DifAi's own demo booking page (public; owner 2026-12-27).
apiRouter.use('/demo', demoRouter);
apiRouter.use('/webhooks', webhooksRouter);

// Public market-research questionnaire (Legal_AI_Survey.md + lexdraft-survey.md).
// Rate-limited at the IP level so a single source can't flood the table.
//
// Order matters: mount /survey/drafts BEFORE /survey so the specific sub-path
// matches first. The draft endpoints get a more permissive limiter - one
// respondent typically generates 30-60 PUTs across a session.
apiRouter.use('/survey/drafts', surveyDraftLimiter, surveyDraftRouter);
apiRouter.use('/survey', signUpLimiter, surveyRouter);

// Secure share links: /s/<token> is public (rate limited); managing links needs sign-in.
apiRouter.use('/s', shareOpenLimiter, publicShareRouter);
// hearings-calendar-feed: public, the link is the key (Apple/Google/Outlook poll it).
apiRouter.use('/calendar', calendarFeedLimiter, publicCalendarRouter);
// GST invoice link sent on WhatsApp (invoice-whatsapp.md): public, 7 days, that one PDF only.
apiRouter.get('/i/:token', shareOpenLimiter, async (req, res, next) => {
  try {
    const id = await invoiceWhatsappService.resolve(String(req.params.token));
    const inv = id ? await subscriptionInvoiceService.find(id, null) : null;
    if (!inv) { res.status(404).type('text/plain').send('This invoice link has expired. Download the invoice from Plan & Billing in DifAi.'); return; }
    sendInvoicePdf(res, inv.invoice_no, await subscriptionInvoiceService.pdf(inv));
  } catch (err) { next(err); }
});
apiRouter.use('/share-links', requireAuth, requireActivePlan, shareLinksRouter);

// Mixed: GET /by-token/:token + POST /by-token/:token/accept are public,
// everything else under /invitations applies requireAuth via the router itself.
apiRouter.use('/invitations', invitationsRouter);

// Mixed, same reasoning as /invitations: GET/POST /accept/by-token/:token are
// public (the receiving advocate may not have an account yet); everything
// else applies requireAuth via the router itself. No requireActivePlan at the
// mount level - a brand-new co-counsel guest has no plan to check yet, and a
// lapsed-plan advocate should still be able to accept/decline a handover.
apiRouter.use('/co-counsel', coCounselRouter);

// Mixed, same reasoning as /co-counsel: the signer-facing by-token/*
// endpoints are public (a client or opposing counsel usually has no
// DifAi account); everything else under /esign applies requireAuth via
// the router itself. No requireActivePlan at the mount level for the same
// reason as co-counsel's guest path - a signer isn't on any firm's plan.
apiRouter.use('/esign', esignRouter);

// Protected. `requireActivePlan` runs after `requireAuth` on every feature
// mount and returns 402 (PaymentRequired) when firms.plan_status is
// past_due/cancelled, or when renews_at is in the past for a non-trial
// firm. Superadmins + impersonation sessions bypass the check.
// `/me*` is deliberately excluded so users can still log in to manage
// profile / billing after their plan lapses.
apiRouter.use('/dashboard', requireAuth, requireActivePlan, dashboardRouter);
apiRouter.use('/credits', requireAuth, requireActivePlan, creditsRouter);
apiRouter.use('/search', requireAuth, requireActivePlan, searchRouter);
apiRouter.use('/firm', requireAuth, requireActivePlan, firmRouter);
apiRouter.use('/cases', requireAuth, requireActivePlan, casesRouter);
apiRouter.use('/case-notes', requireAuth, requireActivePlan, idempotency, caseNotesRouter);
apiRouter.use('/hearings', requireAuth, requireActivePlan, idempotency, hearingsRouter);
apiRouter.use('/tasks', requireAuth, requireActivePlan, idempotency, tasksRouter);
apiRouter.use('/documents', requireAuth, requireActivePlan, idempotency, documentsRouter);
apiRouter.use('/drafting', requireAuth, requireActivePlan, draftingRouter);
apiRouter.use('/handwriting', requireAuth, requireActivePlan, idempotency, handwritingRouter); // handwritten-notes
apiRouter.use('/draft-templates', requireAuth, requireActivePlan, draftTemplatesRouter);
apiRouter.use('/firm-formats', requireAuth, requireActivePlan, firmFormatsRouter);
apiRouter.use('/drafts',   requireAuth, requireActivePlan, draftsRouter);
apiRouter.use('/reviews',  requireAuth, requireActivePlan, reviewsRouter);
apiRouter.use('/presence', requireAuth, requireActivePlan, presenceRouter);
apiRouter.use('/calendar-feed', requireAuth, requireActivePlan, calendarFeedRouter);
apiRouter.use('/review',   requireAuth, requireActivePlan, reviewRouter);
apiRouter.use('/mock-arguments', requireAuth, requireActivePlan, mockArgumentsRouter);
apiRouter.use('/title-reports', requireAuth, requireActivePlan, titleReportsRouter);
apiRouter.use('/matter-intel', requireAuth, requireActivePlan, matterIntelRouter);
apiRouter.use('/matter-chat',  requireAuth, requireActivePlan, matterChatRouter);
// Internal team messaging (DMs, groups, matter discussions) + its SSE stream.
apiRouter.use('/team-chat',    requireAuth, requireActivePlan, teamChatRouter);
apiRouter.use('/letterheads', requireAuth, requireActivePlan, letterheadsRouter);
apiRouter.use('/research', requireAuth, requireActivePlan, researchRouter);
apiRouter.use('/laws',     requireAuth, requireActivePlan, lawsRouter);
apiRouter.use('/ecourts',  requireAuth, requireActivePlan, ecourtsRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingRouter);
// The portal's own menus, live over each advocate's eFiling session.
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalEpayRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalApplicationsRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalPleadingsRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalVakalatRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalPortfolioRouter);
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalCaseFilingRouter);
// The portal saved into DifAi's matters (eFiling portal -> DifAi sync).
apiRouter.use('/efiling',  requireAuth, requireActivePlan, efilingPortalSyncRouter);
// Tamil Nadu Land Records eServices (patta / chitta / A-Register / FMB / TSLR).
apiRouter.use('/land-records', requireAuth, requireActivePlan, landRecordsRouter);
apiRouter.use('/judges',   requireAuth, requireActivePlan, judgesRouter);
apiRouter.use('/clauses',     requireAuth, requireActivePlan, clausesRouter);
apiRouter.use('/clients',     requireAuth, requireActivePlan, clientsRouter);
apiRouter.use('/leads',       requireAuth, requireActivePlan, leadsRouter);
apiRouter.use('/invoices',    requireAuth, requireActivePlan, invoicesRouter);
apiRouter.use('/expenses',    requireAuth, requireActivePlan, expensesRouter);
apiRouter.use('/limitations', requireAuth, requireActivePlan, limitationsRouter);
apiRouter.use('/diary',       requireAuth, requireActivePlan, diaryRouter);
apiRouter.use('/reminders',   requireAuth, requireActivePlan, idempotency, remindersRouter);
apiRouter.use('/diary-assistant', requireAuth, requireActivePlan, diaryAssistantRouter);
apiRouter.use('/archive',     requireAuth, requireActivePlan, archiveRouter);
apiRouter.use('/physical-documents', requireAuth, requireActivePlan, physicalDocumentsRouter);
apiRouter.use('/analytics',   requireAuth, requireActivePlan, analyticsRouter);
// Two-step login. Mounted BEFORE `/me`: `/me` runs requireAuth on every
// path under it, which refused the anonymous sign-in step
// (POST /me/mfa/verify-challenge, the client has a challengeId but no token
// yet). The router applies requireAuth itself to everything else.
apiRouter.use('/me/mfa', meMfaRouter);
apiRouter.use('/me/bar-verification', requireAuth, barVerificationRouter);
apiRouter.use('/me',          requireAuth, meRouter);
apiRouter.use('/session',     requireAuth, sessionRouter); // session-renew
// Plan & billing (Razorpay). Mixed: the webhook, pay page, callback and renew-checkout are
// public, the rest require auth. No requireActivePlan so lapsed firms can pay.
apiRouter.use('/billing', billingRouter);
// Post-sign-up onboarding (plan + practice details). Auth only, no plan gate.
apiRouter.use('/onboarding', requireAuth, onboardingRouter);
// In-app notification feed. requireAuth but NOT requireActivePlan — a user
// with a lapsed plan should still be able to read and clear their bell.
apiRouter.use('/notifications', requireAuth, notificationsRouter);
apiRouter.use('/me/dpdp',     requireAuth,  meDpdpRouter);

// Sweep B features - statute reference, calculators, conflict + coverage,
// practice analytics, engagement letters, caseload health, financial exports.
apiRouter.use('/sanhita',             requireAuth, requireActivePlan, sanhitaRouter);
apiRouter.use('/calculators',         requireAuth, requireActivePlan, calculatorsRouter);
apiRouter.use('/conflicts',           requireAuth, requireActivePlan, conflictsRouter);
apiRouter.use('/coverage',            requireAuth, requireActivePlan, coverageRouter);
apiRouter.use('/practice-analytics',  requireAuth, requireActivePlan, practiceAnalyticsRouter);
apiRouter.use('/engagement',          requireAuth, requireActivePlan, engagementRouter);
apiRouter.use('/caseload-health',     requireAuth, requireActivePlan, caseloadHealthRouter);
apiRouter.use('/exports',             requireAuth, requireActivePlan, exportsRouter);


// Platform admin - superadmin only, impersonation sessions blocked.
apiRouter.use('/admin', requireAuth, requireSuperadmin, adminRouter);
// Internal error log - superadmin-only viewer + resolve actions.
apiRouter.use('/admin/errors', requireAuth, requireSuperadmin, adminErrorsRouter);
// Sales pipeline, automations and WhatsApp flows (sales-pipeline.md).
apiRouter.use('/admin/sales', requireAuth, requireSuperadmin, adminSalesRouter);
// Sales staff management, owner only (sales-team.md).
apiRouter.use('/admin/sales-team', requireAuth, requireSuperadmin, adminSalesTeamRouter);
// Sales dashboard for sales staff and superadmins (sales-team.md). A sales
// staff session can reach nothing else (requireAuth's SALES_ALLOWED_PATH).
// Pop-ups and the live stream for /sales (sales-team.md), before the main router.
apiRouter.use('/sales/notifications', requireAuth, requireSalesAccess, salesNotificationsRouter);
apiRouter.use('/sales/stream', requireAuth, requireSalesAccess, salesStreamRouter);
apiRouter.use('/sales', requireAuth, requireSalesAccess, salesRouter);
// Traffic channels, sign-ups by source, active users, live now (admin-analytics.md).
apiRouter.use('/admin/analytics', requireAuth, requireSuperadmin, adminAnalyticsRouter);
// Billing ledger + one firm's billing timeline (razorpay-billing.md).
apiRouter.use('/admin/billing/ledger', requireAuth, requireSuperadmin, adminBillingRouter);
// Free (complimentary) accounts (complimentary-accounts.md).
apiRouter.use('/admin/complimentary', requireAuth, requireSuperadmin, adminComplimentaryRouter);
// Overview "needs attention" list + lead counts (admin-command-center.md).
apiRouter.use('/admin/command-center', requireAuth, requireSuperadmin, adminCommandRouter);
// Terms + Privacy PDF emails: list + "Send again" (legal-pack-email.md).
apiRouter.use('/admin/legal-pack', requireAuth, requireSuperadmin, adminLegalPackRouter);
