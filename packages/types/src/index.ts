// Shared domain types - the contract between apps/web and apps/api.
// Mirrors the data shapes the design uses (see _design/lexdraft/project/data.jsx).

import type { TrafficChannel } from './admin-analytics';
export type ID = string;

export type CaseType =
  | 'Civil'
  | 'Criminal'
  | 'Commercial'
  | 'Property'
  | 'Banking'
  | 'Family'
  | 'Tax'
  | 'Other';

export type CaseStage =
  | 'Filing'
  | 'Summons'
  | 'WS'
  | 'Evidence'
  | 'Arguments'
  | 'Judgment'
  | 'Appeal'
  | 'Other';

export type CaseStatus = 'Active' | 'Pending' | 'Closed' | 'Archived';

export interface Case {
  id: ID;
  cnr: string;
  title: string;
  court: string;
  stage: CaseStage | string;
  client: string;
  status: CaseStatus;
  /** Next hearing date in ISO format (YYYY-MM-DD). */
  next: string;
  type: CaseType | string;
  /** Firm-side toggle: surface this matter in the client portal. */
  visibleToClient?: boolean;
  /** Private case (migration 0144): only the people on it can see it. */
  isPrivate?: boolean;

  // ---- eCourts identity (migration 0053) ----
  // All optional / nullable: rows pre-dating the eCourts sync have nothing
  // here, and rows whose CNR isn't on eCourts (e.g. private arbitration,
  // foreign matters) never populate them.
  estCode?: string | null;
  courtCode?: number | null;
  districtCode?: number | null;
  stateCode?: number | null;
  filingNo?: string | null;
  efilNo?: string | null;
  judge?: string | null;
  // FIR linkage (criminal matters).
  firNo?: string | null;
  firYear?: number | null;
  policeStCode?: number | null;
  /** Raw caret-delimited FIR detail string from eCourts ("21^Station^Year"). */
  firDetails?: string | null;
  /** ISO timestamp of the last successful eCourts sync; null until first sync. */
  ecourtsSyncedAt?: string | null;
}

/** Linked Act + Section row (migration 0053, table `case_acts`). */
export interface CaseAct {
  id: ID;
  caseId: ID;
  actName: string;
  section: string;
  position: number;
  source: 'ecourts' | 'manual';
}

/** Party row (migration 0053, table `case_parties`). */
export interface CaseParty {
  id: ID;
  caseId: ID;
  side: 'petitioner' | 'respondent';
  partyName: string;
  /** Free-text role/legal-heir/litigant-status from eCourts. */
  roleLabel?: string | null;
  advocateName?: string | null;
  position: number;
  source: 'ecourts' | 'manual';
}

export interface Hearing {
  id?: ID;
  /** HH:mm 24h. */
  time: string;
  case: string;
  court: string;
  purpose: string;
  status: 'today' | 'upcoming' | 'past';
  /** Presiding judge/bench, when known. */
  judge?: string | null;
  /** Parent matter id, when the read joins through `cases`. */
  caseId?: ID;
  /** Advocate the hearing is assigned to, when set. */
  assignedToUserId?: ID | null;
  /** What happened at the hearing, when recorded (migration 0138). Only
   *  'adjourned' today; absent when nothing is recorded. */
  outcome?: 'adjourned' | null;
  /** YYYY-MM-DD the hearing was adjourned to (outcome 'adjourned'). */
  adjournedTo?: string | null;
  /** Optional reason given for the adjournment. */
  outcomeNote?: string | null;
}

export type AlertTone = 'vermillion' | 'amber' | 'cobalt' | 'sage';

export interface Alert {
  id?: ID;
  type: AlertTone;
  text: string;
  detail: string;
}

export interface DocumentRecord {
  id?: ID;
  name: string;
  type: string;
  /** Human-readable timestamp like "2h ago". */
  updated: string;
  case: string;
  /** doc-sync: the matter this document is filed under, by id. Survives a
   *  rename of the matter; the `case` label is kept in step for display. Null
   *  when the label matches no single live matter. */
  caseId?: ID | null;
  /** Distinguishes uploaded physical documents from in-app drafts so the
   *  viewer can pick the right preview path. Optional for backwards-compat. */
  kind?: 'document' | 'draft';
  /** An edited Word copy of an imported draft: Edit opens this draft. */
  draftId?: ID;
  /** The draft behind this row (a `kind: 'draft'` row, or `draftId`) is a
   *  teammate's, read-only to the viewer: open it, or "Make a copy". */
  draftReadOnly?: boolean;
  /** review-copy: this PDF is a saved review; "Open review" opens it. */
  reviewId?: ID;
  /** True when an uploaded file is attached. Set by the list endpoint so the
   *  table can show a file icon without paying the cost of the base64 blob. */
  hasFile?: boolean;
  /** Original uploaded filename (e.g. "plaint.pdf"). */
  fileName?: string;
  /** MIME type of the uploaded file (e.g. "application/pdf"). */
  fileMime?: string;
  /** File size in bytes. */
  fileSize?: number;
  /** Base64 contents of the uploaded file. Returned by GET /documents/:id
   *  only on the legacy/in-memory path. New uploads go through presigned URLs
   *  and clients should use `downloadUrl` instead.
   *  @deprecated prefer the presigned-URL flow. */
  fileBase64?: string;
  /** Opaque object key in the configured storage driver (local|s3|r2). */
  storageKey?: string;
  /** Firm-side toggle: surface this document in the client portal. */
  sharedWithClient?: boolean;
  /** Firm-side toggle: client must acknowledge receipt before "Action needed"
   *  pill clears. Paired with `signedAt` on the portal side. */
  requiresAcknowledgement?: boolean;
  /** Set when a client has acknowledged the document. */
  signedAt?: string;
  /** team-docs: who uploaded / made this document (name), when known. */
  createdByName?: string | null;
  /** team-docs: the document this one is a copy of (marked / edited / duplicate). */
  parentDocumentId?: ID | null;
  /** team-docs: the draft this one was made from (a marked copy of a draft). */
  parentDraftId?: ID | null;
  /** ISO time the row was made. */
  createdAt?: string;
  /** In the Bin since this ISO time (migration 0139). Only Bin listings carry it. */
  deletedAt?: string;
}

export interface DocumentUploadUrlRequest {
  fileName: string;
  fileMime: string;
  fileSize: number;
}

export interface DocumentUploadUrlResponse {
  /** URL the client PUTs the binary body to. */
  uploadUrl: string;
  /** Storage key the client must echo back to /finalize. */
  storageKey: string;
  /** ISO timestamp the URL stops being valid. */
  expiresAt: string;
  /** Mime the client must send in the PUT's Content-Type header. */
  requiredContentType: string;
}

export interface DocumentDownloadUrlResponse {
  downloadUrl: string;
  expiresAt: string;
}

export type TaskPriority = 'very_high' | 'high' | 'medium' | 'low';
export type TaskColumn = 'pending' | 'progress' | 'review' | 'done';

export interface Task {
  id: ID;
  title: string;
  case: string;
  /** ISO date YYYY-MM-DD. */
  due: string;
  priority: TaskPriority;
  /** Initials of the assignee (matches design). */
  assignee: string;
  comments: number;
  column: TaskColumn;
  /** Linked matter (migration 0089); null when unlinked / not yet migrated. */
  caseId?: ID | null;
  /** The member the task is for (migration 0118); null on older tasks. */
  assigneeUserId?: ID | null;
  /** Their full name, for the board and filters. */
  assigneeName?: string | null;
  /** Who assigned it ("Assigned by me"). */
  createdByUserId?: ID | null;
  /** Their name ("Waiting for review by …"). */
  createdByName?: string | null;
  /** task-review (migration 0143): someone else assigned it, so only they or a
   *  firm admin can mark it done (approve) or send it back. False for a task
   *  nobody assigned or one the assignee made for themselves. */
  needsApproval?: boolean;
  /** The signed-in user may approve / send back / mark this task done. */
  canApprove?: boolean;
  /** In Review and the signed-in user is one of the people asked to review it. */
  awaitingMyReview?: boolean;
}

/** task-review: one entry in a task's history (migration 0143). */
export type TaskEventKind = 'submitted' | 'approved' | 'sent_back' | 'comment';

export interface TaskEvent {
  id: ID;
  kind: TaskEventKind;
  /** The note, the send-back comment or the comment itself ('' when none). */
  note: string;
  actorUserId: ID | null;
  actorName: string;
  /** Work linked when it was submitted (documents still in Documents). */
  documents: Array<{ id: ID; name: string; hasFile: boolean; inBin?: boolean }>;
  createdAt: string;
}

/** One member's live workload on the Team page (GET /firm/team). */
export interface TeamMemberWorkload {
  userId: ID;
  name: string;
  role: string;
  /** Cases where they are the lead advocate and the case is active/pending. */
  leadCases: number;
  /** Hearings assigned to them in the next 7 days (today included). */
  hearingsThisWeek: number;
  /** Their tasks not yet done. */
  openTasks: number;
  /** Of those, past the due date. */
  overdueTasks: number;
}

export interface TaskBoard {
  pending: Task[];
  progress: Task[];
  review: Task[];
  done: Task[];
}

export type UserRole = 'Solo Advocate' | 'Practice Lead' | 'Managing Partner' | string;

/** Plan a firm is on. Mirrors the admin-only `FirmPlanTier` so tenants can read it too. */
export type UserPlan = 'Solo' | 'Practice' | 'Firm';

export interface User {
  id: ID;
  name: string;
  email: string;
  role: UserRole;
  firm?: string;
  /** Plan tier of the user's firm. Absent for users not yet attached to a firm. */
  plan?: UserPlan;
  isSuperadmin?: boolean;
  /** DifAi sales staff (sales-team.md): signs in at /sales and can use only
   *  the sales dashboard. Absent for everyone else. */
  salesRole?: 'rep' | 'manager';
  /** Bar Council enrolment number captured at sign-up. Surfaced so
   *  downstream UI (letterhead designer, profile cards) can avoid
   *  re-asking for it. */
  enrolment?: string;
  /** Primary court the practitioner appears before. Captured at sign-up. */
  primaryCourt?: string;
  /** Comma-separated list of practice areas captured at sign-up. */
  practiceAreas?: string;
  /** BCP-47 default language for AI-facing features (Mock Arguments today).
   *  Migration 0039 backfills 'en-IN'; users override via Settings. */
  defaultLanguageCode?: string;
  /** Lifecycle status of the user's firm — 'trial' | 'active' | 'past_due'
   *  | 'cancelled'. Surfaced so the web shell can render the trial banner
   *  and gates without a second round-trip. Absent for users not yet
   *  attached to a firm. */
  planStatus?: 'trial' | 'active' | 'past_due' | 'cancelled';
  /** When the firm's trial ends. Null on paid/legacy firms (no trial clock).
   *  ISO timestamp. */
  trialEndsAt?: string | null;
  /** True when the firm was provisioned through the interactive-demo
   *  funnel — UI badges the session and surfaces "Convert to a real
   *  account" CTAs. */
  isDemo?: boolean;
  /** eFiling, Clause Bank, Matter Intelligence, Title Reports and Mock
   *  Arguments show "Coming soon" for this account (server COMING_SOON_EMAILS). */
  comingSoon?: boolean;
  /** Self-serve account that has not finished /onboarding yet (plan +
   *  practice details). Absent once done. */
  needsOnboarding?: boolean;
  /** Has not agreed to the current Terms + Privacy version (consent_log).
   *  The app shows the consent screen first. */
  needsTermsAcceptance?: boolean;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface SignInRequest {
  email: string;
  password: string;
}

export interface SignUpRequest {
  /** The unticked-by-default Terms + Privacy box; the auth routes require true. */
  acceptTerms?: true;
  email: string;
  password: string;
  name: string;
  /** solo + student land on the free launch plan; group + firm on a
   *  14-day trial of the Firm plan. */
  role: 'solo' | 'student' | 'group' | 'firm';
  firm?: string;
  enrolment?: string;
  primaryCourt?: string;
  practiceAreas?: string;
  /** Sign-up profile (migration 0095). */
  city?: string;
  state?: string;
  college?: string;
  studyYear?: string;
  teamSize?: string;
  /** Plan picked on the first sign-up step (migration 0096). */
  plan?: BillingPlanId;
  billingCycle?: BillingCycle;
  /** What landed the user here. Drives the firm's initial plan_status:
   *  trial gets a 14-day clock; paid lands directly active; demo is a
   *  trial with the is_demo flag set so the UI can badge / convert it. */
  intent?: 'trial' | 'paid' | 'demo';
  /** First visit's source, saved in the browser (migration 0131). */
  cameFrom?: CameFrom;
}

/** Where a sign-up first came from (features/came-from.md). ref = host of the
 *  site that sent the first visit; landing = first DifAi page; utm_* tags. */
export interface CameFrom {
  ref?: string;
  landing?: string;
  firstSeen?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  /** The landing URL had fbclid / gclid (the ids themselves are never kept). */
  fbclid?: boolean;
  gclid?: boolean;
  /** ?ref= on a colleague's invite link. */
  refCode?: string;
  /** Analytics visitor id (localStorage difai-vid): links the sign-up to its visits (admin-analytics.md). */
  vid?: string;
}

export interface DashboardSummary {
  user: Pick<User, 'name' | 'role'>;
  /** Every hearing listed today across the firm. */
  hearings: Hearing[];
  /** Today's hearings assigned to the caller, plus unassigned ones. */
  myHearings: Hearing[];
  alerts: Alert[];
  recentDocs: DocumentRecord[];
  stats: {
    activeMatters: number;
    clients: number;
    unread: number;
    revenueFY: string;
  };
}

/** GET /search?q= - firm-wide quick search behind Ctrl+K. Each list is
 *  omitted (empty) when the caller lacks the feature to open that kind. */
export interface SearchResults {
  q: string;
  cases: Array<{ id: ID; title: string; cnr: string; court: string; client: string; matchedParty?: string }>;
  clients: Array<{ id: ID; name: string; type: string }>;
  leads: Array<{ id: ID; name: string; stage: string }>;
  /** The viewer's own drafts and those filed to cases they can see.
   *  `readOnly`: a teammate's (open from its case, `caseId`). */
  drafts: Array<{ id: ID; title: string; docType: string; readOnly?: boolean; caseId?: ID | null }>;
  documents: Array<{ id: ID; name: string; caseId: ID | null; caseLabel: string }>;
}

/** One hearing row on the "advocate's day" dashboard. */
export interface DayHearing {
  id: ID;
  caseId: ID;
  case: string;
  /** YYYY-MM-DD */
  date: string;
  /** HH:mm 24h */
  time: string;
  court: string;
  purpose: string;
  judge: string | null;
  /** Assigned to the caller (per-hearing override, else matter lead). */
  mine: boolean;
  /** Nobody assigned and the matter has no lead. */
  unassigned: boolean;
  /** Name of the advocate appearing (override, else matter lead); null if none.
   *  Optional so older API builds still type-check on the client. */
  advocate?: string | null;
}

export interface AttentionItem {
  id: ID;
  label: string;
  detail?: string;
  /** In-app route to act on it, e.g. "/app/cases/<id>". */
  to: string;
}

export interface AttentionGroup {
  key:
    | 'limitations' | 'objections' | 'noNextDate' | 'reviews'
    | 'esign' | 'overdueTasks';
  count: number;
  /** A few rows to show inline; `count` may be larger. */
  items: AttentionItem[];
  /** Where "View all" goes. */
  to: string;
  tone: 'danger' | 'warning' | 'info';
}

/**
 * GET /dashboard/today - everything the advocate needs for the day, in one
 * read. Sections the caller isn't allowed to see are omitted (null), never
 * zero-filled, so the UI can hide them instead of showing false zeros.
 */
export interface DashboardToday {
  /** Local YYYY-MM-DD the server considers "today". */
  date: string;
  user: { name: string; role: string };
  /** True for partners / firm admins / PG leads: offer a Mine/Firm switch. */
  canSeeFirm: boolean;
  hearingsToday: DayHearing[];
  /** Tomorrow through today+7, ordered by date then time. */
  hearingsWeek: DayHearing[];
  attention: AttentionGroup[];
  practice: {
    activeMatters: number;
    /** Every live matter (any status), for "N of M total". */
    totalMatters: number;
    /** null when the caller lacks billing.view */
    revenueFY: string | null;
    overdueInvoices: { count: number; amount: string } | null;
    /** null when the caller lacks leads.view */
    openLeads: number | null;
  };
}

export interface FirmMember {
  id: ID;
  name: string;
  role: string;
  /** Initials for the avatar. */
  initials: string;
  activeMatters: number;
  /** Hours billed in the current month. */
  billableHours: number;
  /** Win rate as a percentage 0-100 across closed matters this FY. */
  winRate: number;
  status: 'Active' | 'On leave' | 'Inactive';
}

export interface PracticeAreaSlice {
  name: string;
  matters: number;
  /** INR string with a ₹ prefix, e.g. "₹4.2L". */
  revenue: string;
  /** Share of total firm revenue 0-1. */
  share: number;
}

export interface TopClient {
  name: string;
  /** INR string with a ₹ prefix. */
  billed: string;
  matters: number;
  /** Last activity, human-readable. */
  lastActivity: string;
}

export interface CaseStageSlice {
  stage: string;
  count: number;
}

export interface MonthlyRevenuePoint {
  /** Short month label (e.g. "Jan"). */
  month: string;
  value: number;
}

export interface FirmDashboardSummary {
  firm: {
    name: string;
    seats: number;
    seatsUsed: number;
    /** Friendly date string, e.g. "FY 25-26 · Q4". */
    period: string;
  };
  stats: {
    totalMatters: number;
    activeMatters: number;
    revenueFY: string;
    revenueDeltaPct: number;
    billableHoursMonth: number;
    realizationPct: number;
    advocatesActive: number;
    clientsActive: number;
  };
  members: FirmMember[];
  practiceAreas: PracticeAreaSlice[];
  topClients: TopClient[];
  caseStages: CaseStageSlice[];
  monthlyRevenue: MonthlyRevenuePoint[];
  alerts: Alert[];
  hearingsToday: Hearing[];
}

export interface DraftRequest {
  docType: string;
  language: 'EN' | 'HI' | 'TA';
  tone: 'Professional' | 'Firm' | 'Urgent' | 'Conciliatory';
  fields: Record<string, string>;
  /** ISO yyyy-mm-dd. Date the document is dated/issued. Defaults to today on the server if omitted. */
  draftDate?: string;
  /** Optional case id - when set, the server may fold case_notes attached to
   *  this case into the LLM prompt (governed by `includeNotes`). */
  caseId?: ID;
  /** Default true. When false, notes are not pulled even if `caseId` is set. */
  includeNotes?: boolean;
  /** Optional whitelist - when present, only these note ids are folded in.
   *  When omitted, all notes the user can see for the case are included. */
  noteIds?: ID[];
  /** A client-made uuid for this run, so a Stop can cancel it
   *  (POST /drafting/cancel). Without one, a lost connection and a Stop look
   *  the same: the draft carries on in the background. */
  runId?: string;
}

// ---- Case Notes ------------------------------------------------------------

export type CaseNoteVisibility = 'shared' | 'private';
export type CaseNoteSource = 'typed' | 'uploaded';
export type CaseNoteExtractionStatus = 'pending' | 'ok' | 'failed';

export interface CaseNote {
  id: ID;
  /** my-notes (0171): null = not on a case yet (then always private). */
  caseId: ID | null;
  /** The case's title, sent by GET /case-notes/mine. */
  caseTitle?: string;
  authorId: ID;
  authorName: string;
  visibility: CaseNoteVisibility;
  source: CaseNoteSource;
  title?: string;
  body: string;
  /** Upload metadata - present only when source === 'uploaded'. */
  file?: {
    name: string;
    mime: string;
    size: number;
    storageKey: string;
    extractionStatus: CaseNoteExtractionStatus;
    extractionError?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface CreateTypedNoteRequest {
  title?: string;
  body: string;
  visibility?: CaseNoteVisibility;
}

export interface UpdateCaseNoteRequest {
  title?: string;
  body?: string;
  visibility?: CaseNoteVisibility;
  /** my-notes: a case id adds the note to that case; null takes it off. */
  caseId?: ID | null;
}

export interface FinalizeUploadedNoteRequest {
  title?: string;
  visibility?: CaseNoteVisibility;
  storageKey: string;
  fileName: string;
  fileMime: string;
  fileSize: number;
}

export interface DraftResponse {
  docType: string;
  text: string;
  generatedAt: string;
  /** Pages past the credit balance were cut from `text`. */
  locked?: DraftLock;
}

// ---- Grounded drafting pipeline (reason -> BNS/BNSS sections -> draft) -------
// The advocate types/dictates a plain-language matter ("the reason"); the server
// runs EXTRACT -> CLASSIFY (KB-grounded) -> DRAFT -> VERIFY and returns a
// review-grade result. CLASSIFY may only pick sections that exist in the offence
// knowledge base, and VERIFY blocks export on unauthorised or repealed-law
// citations. Shapes mirror drafting-orchestrator.service.ts on the API.

/** One AI-generated block the skeleton wants written (facts/grounds/prayer). */
export interface DraftBlockSpec {
  block: string;
  instruction: string;
}

export interface DraftPipelineRequest {
  docType: string;
  forum: string;
  /** The advocate's brief — typed text or corrected voice transcript. */
  brief: string;
  requiredFields?: string[];
  blocks: DraftBlockSpec[];
  provider?: 'xai' | 'anthropic';
}

export interface PipelineExtractResult {
  parties?: Record<string, unknown>;
  case_refs?: Record<string, unknown>;
  dates?: unknown[];
  alleged_offences?: string[];
  relief_sought?: string | null;
  facts_narrative?: string;
  needs_clarification?: string[];
}

export interface PipelineResolvedSection {
  id: string;
  citation: string;
  offenceName: string;
  verified: boolean;
  status: string;
  confidence?: string;
  ingredientsMissing?: string[];
}

export interface PipelineVerifyResult {
  pass: boolean;
  unauthorised_citations: string[];
  unsupported_facts: string[];
  placeholders_remaining: string[];
  old_law_references: string[];
  notes: string;
}

export interface DraftPipelineResponse {
  modelUsed: string;
  stagesRun: { extract: boolean; classify: boolean; draft: boolean; verify: boolean };
  facts: PipelineExtractResult;
  sections: PipelineResolvedSection[];
  considerInstead: Array<{ id: string; citation: string; offenceName: string; reason: string }>;
  unresolvedOffences: string[];
  draft: Record<string, string>;
  /** Pages past the credit balance were cut from `draft`. */
  locked?: DraftLock;
  verify: PipelineVerifyResult | null;
  /** True when VERIFY flagged unauthorised/old-law citations — block export. */
  blocked: boolean;
  advisories: string[];
}

// ---- One-input auto draft (brief -> triage -> grounded pipeline) ------------
// The advocate gives only a plain-language brief (typed or dictated); the server
// decides the document type/forum and runs the grounded pipeline. No tab-picking.

export interface AutoDraftRequest {
  brief: string;
  provider?: 'xai' | 'anthropic';
  /** Set when the advocate corrected the detected document type. */
  docTypeOverride?: string;
  /** Advocate-corrected offence-KB section ids; skips auto-classification. */
  sectionsOverride?: string[];
  /** The advocate's own format text; the agent drafts into it. */
  templateFormat?: string;
}

export interface AutoDraftResponse {
  triage: {
    docType: string;
    forum: string;
    confidence: 'high' | 'medium' | 'low';
    reasoning: string;
    alternatives: string[];
  };
  /** Null when the agent is uncertain and is asking the advocate to confirm the
   *  document type before drafting (see needsConfirmation). */
  pipeline: DraftPipelineResponse | null;
  /** True when triage is uncertain (low confidence / snapped): confirm the
   *  document type before the pipeline runs. */
  needsConfirmation?: boolean;
}

// ---- Conversational drafting chat -------------------------------------------
// A real chat brain in front of the drafting engine: it converses (greet, answer,
// decline off-topic) and only invokes the grounded drafting engine when the
// advocate describes a real matter. Legal content still comes from `draft`.

export type DraftChatIntent = 'greeting' | 'question' | 'off_topic' | 'ready_to_draft';

export interface DraftChatTurn {
  role: 'advocate' | 'assistant';
  text: string;
}

export interface DraftChatRequest {
  message: string;
  history?: DraftChatTurn[];
  provider?: 'xai' | 'anthropic';
}

export interface DraftChatResponse {
  intent: DraftChatIntent;
  /** The assistant's natural-language reply. */
  reply: string;
  /** The grounded drafting result — present only when intent is ready_to_draft
   *  and the engine ran. Null on a conversational-only turn. */
  draft: AutoDraftResponse | null;
}

// ---- Draft field extraction (dictate/type a brief -> structured fields) -----
// The advocate dictates or types the matter in free form; the server extracts
// values for the document type's schema fields so the form is pre-filled and
// the gaps can be surfaced for completion. The field spec is supplied by the
// client (the per-doc-type schema lives in the web app's doc-schemas.ts).

export type DraftFieldType = 'text' | 'textarea' | 'select' | 'date' | 'number' | 'currency';

export interface DraftFieldSpec {
  key: string;
  label: string;
  type: DraftFieldType;
  /** Allowed values for `select` fields. */
  options?: string[];
  required?: boolean;
}

export interface ExtractDraftFieldsRequest {
  docType: string;
  /** The advocate's free-form brief (typed or dictated). */
  brief: string;
  /** The fields to extract into — the target document's schema. */
  fields: DraftFieldSpec[];
  /** Optional per-request provider override. Falls back to env.llmProvider. */
  provider?: 'xai' | 'anthropic';
}

export interface ExtractDraftFieldsResponse {
  /** key -> extracted value, only for fields the brief actually covered. */
  values: Record<string, string>;
  /** Provider tag, e.g. 'anthropic:claude-sonnet-4-6' or 'fallback:none'. */
  modelUsed: string;
}

// ---------------------------------------------------------------------------
// Conversational intake — the engine-driven, model-phrased fact-gathering loop.
// See docs/conversational-intake-plan.md. The MODEL only translates (prose ->
// fields, issues -> questions); the ENGINE decides which fields are required and
// whether the matter is legally sound.
// ---------------------------------------------------------------------------

/** How sure we are of a field value, and whether the advocate stated it or the
 *  model derived it. UI + audit metadata only — never sent to the engine. */
export type FieldConfidence = 'stated' | 'inferred' | 'confirmed';

/** How a field value arrived into the fact sheet. `attachment` = read off an
 *  uploaded document (a cheque/memo image, a scanned PDF, a .docx). */
export type FieldSource = 'narration' | 'question' | 'direct-edit' | 'attachment';

/** Per-field provenance recorded alongside every value in the fact map. */
export interface FieldMeta {
  confidence: FieldConfidence;
  /** The supporting span from what the advocate said (empty for direct edits). */
  source: string;
  /** For `inferred`: how the value was derived ("'yesterday' + 2026-09-01"). */
  derivation?: string;
  /** How the value arrived. */
  via: FieldSource;
}

/** One question the model phrased for exactly one engine-reported missing field. */
export interface PhrasedQuestion {
  /** The inbound field key/path this question is for (an engine issue field). */
  field: string;
  /** The natural-language question. */
  question: string;
}

/** A single turn in the intake transcript. */
export interface IntakeTurn {
  role: 'advocate' | 'assistant';
  /** Free text for advocate turns; the phrased prompt / finding for assistant. */
  text: string;
  /** For assistant turns, which loop state produced it. */
  kind?: 'question' | 'refusal' | 'draft' | 'note';
}

/** The engine's 422 validation issue (mirrors the wire contract). */
export interface IntakeIssue {
  field: string;
  code: string; // 'required' | 'type' | 'enum' | 'malformed'
  message: string;
}

/** One field as shown in the always-visible fact-sheet view. */
export interface FactSheetField {
  key: string;
  label: string;
  type: DraftFieldType;
  options?: string[];
  required: boolean;
  /** Present when a value has been gathered. */
  value?: string;
  /** Present when a value has been gathered. */
  meta?: FieldMeta;
  /** True when this field is currently one of the engine's outstanding issues. */
  outstanding: boolean;
  /** The engine's issue code when outstanding (drives the "why" text). */
  issueCode?: string;
}

/** A section of the fact-sheet view (mirrors the doc type's form sections). */
export interface FactSheetSection {
  title: string;
  fields: FactSheetField[];
}

/**
 * The whole state of an intake conversation, returned on every turn. The
 * transcript and the fact-sheet view are two renderings of THIS one object.
 */
export interface IntakeState {
  matterId: string;
  version: number;
  docLabel: string;
  status: 'gathering' | 'refused' | 'generated' | 'closed';
  transcript: IntakeTurn[];
  /** The always-visible, section-grouped fact sheet (§10). */
  factSheet: FactSheetSection[];
  /** The next question(s) to ask — 1-2 per turn, or empty when none pending. */
  questions: PhrasedQuestion[];
  /** Fields downgraded to a typed micro-form control (ask-counter guard, §5.2). */
  directEntryFields: string[];
  /** The standing legal finding while status==='refused' (a pause, not an end). */
  refusal: IntakeRefusal | null;
  /** The rendered document when status==='generated'. */
  draft: IntakeDraft | null;
  /** A SECOND document generated alongside the primary `draft` — e.g. the proof
   *  affidavit the engine derives from a s.138 complaint (same facts, first-person
   *  voice). Present only when a doc type pairs documents AND the primary generated;
   *  carries its own label so the UI can title/download it separately. Absent for
   *  every single-document draft. */
  companionDraft?: (IntakeDraft & { docLabel: string }) | null;
  /** When the format was AUTO-DETECTED from the opening description (startAuto),
   *  the label chosen — so the UI can confirm it and offer a one-click override.
   *  Absent when the advocate picked the format explicitly. */
  detectedDocLabel?: string;
  /** How confident the auto-detection was (only set alongside detectedDocLabel). */
  detectionConfidence?: 'high' | 'medium' | 'low';
  /** Outcome of "Save to my formats" for a format attached in the chat (only on
   *  the start-format response, and only when saving was asked for). */
  formatSave?: { saved: boolean; label?: string; message: string };
  /** The FULL text read off any attached reference document(s) (OCR / PDF / DOCX),
   *  accumulated across attachments. This is the whole content — not just the
   *  fields the extractor could parse — so a "Draft now" can draft from the entire
   *  document (DraftBot-style), and nothing the parser missed is lost. Absent when
   *  no readable document has been attached. */
  sourceText?: string;
  /** Set when the LAST extraction outright FAILED (the model output was truncated
   *  past salvage) on a substantial paste — so the UI shows a "resend or split it"
   *  retry affordance rather than a false per-field "you didn't give me" list. The
   *  matter is still `gathering`; no fields are reported missing (extraction never
   *  succeeded, so nothing can be honestly called absent). Absent on every normal
   *  turn. */
  retryable?: boolean;
  /** IPC/CrPC/Evidence-Act references found in the brief/documents and their
   *  in-force 2023-Sanhita (BNS/BNSS/BSA) replacements. Deterministic, from the
   *  curated concordance; the drafted field values already carry the new sections.
   *  Surfaced so the UI can show "this matter cites 420 IPC → 318 BNS". Absent when
   *  no legacy reference was found. */
  bnsConcordance?: Array<{ old: string; new: string; toAct: 'BNS' | 'BNSS' | 'BSA'; change: string }>;
  /** Who produced `draft`: the engine (court template) or, when the engine's
   *  checks would block a "Draft now", Claude from the facts on record. */
  draftedBy?: 'engine' | 'ai' | 'open';
  /** Points to address before filing (the engine's findings that did not block
   *  the draft). Shown in the "Before filing" checklist. */
  draftNotes?: string[];
  /** Pages past the credit balance: cut from `draft` and held server-side. */
  locked?: DraftLock;
}

export interface IntakeRefusal {
  code: string;
  severity: string;
  reason: string;
  computation: string | null;
  pipeline: string;
  spec: string;
  fields_implicated: string[];
  remedy_hint: string;
}

export interface IntakeDraft {
  blocks: Array<{ key: string; text: string }>;
  signals: { review_banner: string; unverified_marker: string };
  unfilledSlots: string[];
  docxBase64: string | null;
  /** How the body was written: 'composed' = full drafted prose; 'skeleton' =
   *  the engine's plain draft because drafting failed a check (see composeNotice). */
  composeStatus?: 'composed' | 'skeleton';
  /** Plain-language note for the advocate when the body fell back to the
   *  skeleton (e.g. "Two paragraphs need facts: …"). Absent when composed cleanly. */
  composeNotice?: string;
  /** Provisions/judgments the drafted body cites beyond the engine skeleton —
   *  listed for the advocate to check before filing. */
  addedAuthorities?: Array<{ cite: string; source: 'curated' | 'statute-db' | 'judgment'; url?: string }>;
}

/** Start a new intake conversation from the advocate's opening description. */
export interface IntakeStartRequest {
  docLabel: string;
  /** The advocate's free description of the matter. */
  message: string;
  provider?: 'xai' | 'anthropic';
  /** Variant pre-selected from the forms library (e.g. warrant kind). */
  preset?: Record<string, string>;
}

/** Continue an intake conversation with the advocate's next message. */
export interface IntakeReplyRequest {
  matterId: string;
  docLabel: string;
  message: string;
  provider?: 'xai' | 'anthropic';
}

/** Directly edit fact-sheet fields (§10) — equivalent to the advocate stating
 *  them. Always lands as `stated`/`direct-edit`, never `inferred`. */
export interface IntakeEditRequest {
  matterId: string;
  docLabel: string;
  /** field key -> new value (empty string clears the field). */
  edits: Record<string, string>;
  /** Re-draft immediately with [placeholders] for remaining gaps (live panel). */
  draftNow?: boolean;
  /** false (with draftNow): engine re-draft only, no model polish. Typing in the live panel. */
  compose?: boolean;
  /** Draft language (features/regional-languages.md). */
  language?: 'EN' | 'HI' | 'TA' | 'TE' | 'KN' | 'ML' | 'MR' | 'GU' | 'BN' | 'PA' | 'OR' | 'AS';
}

/** One file attached to the intake conversation (session-only, base64). */
export interface IntakeAttachmentFile {
  fileName: string;
  mime: string;
  /** The file contents, base64-encoded (no data: prefix). */
  dataBase64: string;
}

/** Attach files (a cheque/memo image, a scanned PDF, a .docx) as an EXTRACTION
 *  SOURCE. Values read off the documents land `inferred` for the advocate to
 *  confirm; the engine still enforces every hard-stop. Files are not persisted. */
export interface IntakeAttachRequest {
  matterId: string;
  docLabel: string;
  files: IntakeAttachmentFile[];
  /** Optional note the advocate typed alongside the attachment. */
  caption?: string;
}

export interface SavedDraft {
  id: ID;
  title: string;
  docType: string;
  language: 'EN' | 'HI' | 'TA';
  tone: 'Professional' | 'Firm' | 'Urgent' | 'Conciliatory' | string;
  fields: Record<string, string>;
  editedHtml: string;
  bodyText: string;
  draftDate: string | null;
  /** Matter (case title) this draft is filed against, '' if unfiled. */
  matter?: string;
  /** The case it is filed to, by id (migration 0152). Survives a rename and
   *  tells apart two cases with the same title. Null when unfiled, when the
   *  title names no single case, or when the viewer can't see the case. */
  caseId?: string | null;
  /** import-edit-document: the advocate's own uploaded file (never changed). */
  sourceDocumentId?: string | null;
  /** import-edit-document: the Documents row holding the edited Word copy. */
  editedDocumentId?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Who wrote it (review item 11: a draft filed to a case is visible to the
   *  people who can see the case). Null when the author left. */
  authorId?: string | null;
  authorName?: string | null;
  /** The viewer is its author. */
  mine?: boolean;
  /** The viewer may edit, rename, delete or re-file it (its author, or a firm
   *  admin who can see its case). False = read-only: "Make a copy" to change it. */
  canEdit?: boolean;
  /** Its Word copy in Documents (the file saved with a case-linked draft, or an
   *  imported draft's edited copy), for "Download Word copy". */
  wordDocumentId?: string | null;
}

export interface SaveDraftRequest {
  title?: string;
  docType: string;
  language: 'EN' | 'HI' | 'TA';
  tone: 'Professional' | 'Firm' | 'Urgent' | 'Conciliatory';
  fields: Record<string, string>;
  editedHtml: string;
  bodyText: string;
  draftDate?: string;
  /** Matter (case title) to file this draft against. */
  matter?: string;
  /** The case picked, by id: wins over `matter` and sets it to the case title. */
  caseId?: string;
  /** import-edit-document: the uploaded original this draft was opened from. */
  sourceDocumentId?: string;
}

export interface ResearchAnswer {
  query: string;
  answer: string;
  citations: Array<{
    title: string;
    court: string;
    citation: string;
    excerpt: string;
    /** Judgment corpus id (judgments.id) — set on real, retrieved citations. */
    id?: string;
    /** Source PDF of the judgment. */
    url?: string | null;
    /** The judgment's own paragraph number the excerpt is from. */
    paraNo?: number;
    decisionDate?: string | null;
    /** The "[S1]" marker the answer uses for this citation. */
    marker?: string;
  }>;
  /** 'judgments' = synthesised from the real judgment corpus; 'demo' = canned. */
  source?: 'judgments' | 'demo';
  /** Citations the model wrote that are NOT in the retrieved set — stripped
   *  from the answer. Surfaced so the advocate knows something was removed. */
  removedCitations?: string[];
}

export interface ApiError {
  error: string;
  code?: string;
  details?: unknown;
}

// ---- Invitations ----------------------------------------------------------

export type InviteRole =
  | 'Managing Partner'
  | 'Senior Associate'
  | 'Associate'
  | 'Junior Associate'
  | 'Of Counsel'
  | 'Paralegal'
  /** The advocate's clerk: diary, hearings, eCourts, eFiling, no AI (a Munshi seat). */
  | 'Munshi';

/** Access level a custom ("Other") role inherits its permissions from.
 *  Firm Admin is deliberately not offered - invite as Managing Partner. */
export type CustomRoleAccess =
  | 'Partner'
  | 'Senior Associate'
  | 'Associate'
  | 'Paralegal'
  | 'Legal Secretary'
  | 'Intern';

export type InvitationStatus = 'pending' | 'accepted' | 'cancelled' | 'expired';

export interface Invitation {
  id: ID;
  email: string;
  /** A preset InviteRole, or a firm-defined custom role name. */
  role: string;
  firm: string;
  invitedBy: { id: ID; name: string };
  status: InvitationStatus;
  /** Opaque token used in the public acceptance link. */
  token: string;
  /** ISO timestamp. */
  expiresAt: string;
  createdAt: string;
  acceptedAt?: string;
  /** Optional personal note from the inviter. */
  message?: string;
  /** Set on create/resend: true when the link was emailed (SMTP configured),
   *  false when the inviter has to share the link themselves. */
  emailSent?: boolean;
}

/** Public payload safe to expose by token (no internal firm/user IDs). */
export interface InvitationPublic {
  email: string;
  role: string;
  firm: string;
  invitedBy: string;
  expiresAt: string;
  message?: string;
}

export interface CreateInvitationRequest {
  email: string;
  /** A preset role, or 'Other' together with customRoleName + accessLevel. */
  role: InviteRole | 'Other';
  customRoleName?: string;
  accessLevel?: CustomRoleAccess;
  message?: string;
}

export interface AcceptInvitationRequest {
  name: string;
  /** From /auth/signup/otp/verify: Google identity + verified WhatsApp number. */
  signupToken: string;
  /** Strong password for the new account (owner 2026-11-18). */
  password: string;
}

// ---- Platform admin -------------------------------------------------------
// Everything below is consumed only by the /admin tree (and its API routes).
// Tenants never see these shapes.

export type FirmPlanTier = UserPlan;
export type BillingStatus = 'trial' | 'active' | 'past_due' | 'cancelled';
export type FirmStatus = 'active' | 'suspended';
export type UserStatus = 'active' | 'suspended' | 'deactivated';

export interface FirmPlan {
  tier: FirmPlanTier;
  status: BillingStatus;
  /** Monthly recurring revenue in INR (paise-free integer rupees). */
  mrrInr: number;
  /** ISO date YYYY-MM-DD, or null on trial. */
  renewsAt: string | null;
  /** Custom AI credits a month (Enterprise quote); null = the plan's own. */
  creditAllowance: number | null;
}

/** Modules that can be toggled on/off per firm. */
export type FeatureModule =
  | 'drafting'
  | 'cases'
  | 'contracts'
  | 'billing'
  | 'research'
  | 'limitation'
  | 'ecourts'
  | 'analytics'
  | 'firm_dashboard';

export interface FeatureFlag {
  module: FeatureModule;
  enabled: boolean;
  updatedAt: string;
}

export interface FirmBranding {
  /** Display name shown in the firm's app shell (overrides firms.name for UI). */
  displayName: string;
  /** Optional logo URL. */
  logoUrl: string | null;
  /** Hex accent color (e.g. #0A0A0A) - used sparingly per the monochrome system. */
  accentColor: string | null;
}

export interface FirmSummary {
  id: ID;
  name: string;
  plan: FirmPlan;
  status: FirmStatus;
  seats: number;
  seatsUsed: number;
  /** Total cases for this firm. */
  caseCount: number;
  /** AI paused for this firm by the superadmin (admin-ai-spend-guard). */
  aiPaused: boolean;
  /** Plan name for people: "Chambers", "Acme (custom)", "Free launch", "Sanad (v4)". */
  planName: string;
  /** Credits left right now (live grants, read-only). */
  creditsLeft: number;
  /** Land Records override for this firm: null = follow the platform switch + state. */
  landRecords: 'on' | 'off' | null;
  createdAt: string;
  /** Paid and running now (PAID_NOW): only then is plan.mrrInr revenue. Optional for older API builds. */
  payingNow?: boolean;
  /** Internal / test account, left out of every admin number (superadmin
   *  member, test email / phone lists, demo firm, or marked by hand). */
  internal?: boolean;
  /** Marked "Internal / test account" by hand (firms.internal). */
  internalMarked?: boolean;
  /** Who marked the firm internal by hand (name, else email) and when (firms.internal_marked_by / _at). */
  internalMarkedBy?: string | null;
  internalMarkedAt?: string | null;
  /** Why it is internal; null when it is not. */
  internalReason?: 'marked' | 'demo' | 'superadmin' | 'test_list' | null;
  /** One honest status (lib/firm-status on the API: PAID_NOW / FREE_NOW / internal rule). */
  customerStatus?: FirmCustomerStatus;
  /** "Trial (ends 7 Jan 2027)", "Free account · Partner account". */
  customerStatusLabel?: string;
  /** The day the status runs to (paid until, free until, trial end), "YYYY-MM-DD". */
  customerStatusUntil?: string | null;
  /** Members not deleted; 0 = "No users" (left out of firm totals). */
  userCount?: number;
  /** The owner: first Firm Admin, else the first member. */
  ownerName?: string | null;
  ownerEmail?: string | null;
  ownerPhone?: string | null;
}

export type FirmCustomerStatus =
  | 'paying' | 'free' | 'free_launch' | 'trial' | 'trial_ended' | 'past_due'
  | 'unpaid' | 'plan_ended' | 'payment_not_applied' | 'suspended' | 'internal' | 'no_users';

/** The "Customer" summary at the top of a firm's page. */
export interface FirmCustomerSummary {
  ownerId: ID | null;
  /** Where the owner first came from: channel name + campaign ("Meta ads · awareness_dec2026"), '' when not recorded. */
  cameFromLabel: string;
  /** The raw utm / referrer values, for a tooltip. */
  cameFromRaw: string;
  signedUpAt: string;
  /** Last time any member was seen. */
  lastActiveAt: string | null;
  /** lastActiveAt is a day-only record (user_activity_days): show the day, not a time. */
  lastActiveDayOnly?: boolean;
  /** Sum of the firm's GST invoices for real money before GST (₹): ₹1 / simulated test invoices left out. */
  paidTotalExGstInr: number;
  /** Test payments (₹1 or less, or simulated) left out of paidTotalExGstInr, incl. GST. */
  testPaymentsLeftOut?: { count: number; totalInr: number };
  invoices: number;
  /** Real payments (not test, more than ₹1) that have no GST invoice (not in paidTotalExGstInr). */
  paymentsWithoutInvoice?: number;
  /** Next renewal day, "YYYY-MM-DD" (paying firms only). */
  nextRenewal: string | null;
  /** Drafts made (not deleted). */
  aiDrafts: number;
  /** The sales lead for this firm or its owner, if any. */
  leadId: ID | null;
  /** Free account note as given (e.g. "Partner account"). */
  complimentaryNote: string | null;
}

export interface FirmDetail extends FirmSummary {
  customer?: FirmCustomerSummary;
  branding: FirmBranding;
  flags: FeatureFlag[];
  /** Last 20 audit log rows scoped to this firm. */
  recentAudit: AuditLogEntry[];
  members: AdminUserSummary[];
}

/** A DifAi superadmin, as listed on /admin/team (admin-v3-team.md). */
export interface AdminTeamMember {
  id: ID;
  name: string;
  /** Login id: an email or a username such as the original console login. */
  email: string;
  createdAt: string;
  lastSeenAt: string | null;
  mfaEnrolled: boolean;
}

export interface AdminUserSummary {
  id: ID;
  name: string;
  email: string;
  role: string;
  firmId: ID | null;
  firmName: string | null;
  status: UserStatus;
  isSuperadmin: boolean;
  createdAt: string;
  /** Last sign-in (ISO) or null if the user never signed in. */
  lastSeenAt: string | null;
  /** E.164 WhatsApp number verified at sign-up (Google sign-ups). */
  phone?: string | null;
  phoneVerifiedAt?: string | null;
  /** 'google' once a Google account is linked, else 'password'. */
  signInMethod?: 'google' | 'password';
  /** Sign-up profile (migration 0095). Null on older accounts. */
  accountType?: 'advocate' | 'student' | 'firm' | null;
  enrolment?: string | null;
  primaryCourt?: string | null;
  practiceAreas?: string | null;
  city?: string | null;
  state?: string | null;
  college?: string | null;
  studyYear?: string | null;
  teamSize?: string | null;
  /** The account's plan: free launch plan, trial or paid tier. */
  planTier?: FirmPlanTier | null;
  planStatus?: BillingStatus | null;
  freePlan?: boolean;
  trialEndsAt?: string | null;
  /** Paid plans: next renewal, cycle, and the plan picked at sign-up. */
  renewsAt?: string | null;
  billingCycle?: BillingCycle | null;
  selectedPlan?: BillingPlanId | null;
  /** Where the sign-up first came from (migration 0131). Null on older accounts. */
  cameFrom?: CameFrom | null;
  /** cameFrom as a traffic channel (same rule as Traffic & sources), null when not recorded. */
  cameFromChannel?: TrafficChannel | null;
  /** DifAi sales staff (users.sales_role, migration 0170): internal, no firm. */
  salesRole?: 'rep' | 'manager' | null;
  /** Verification details from /onboarding (migration 0097). */
  idDocumentType?: string | null;
  idDocumentNumber?: string | null;
  hasIdDocument?: boolean;
  /** Bar Council check (migration 0102): council id + verified | not_found | name_mismatch | unavailable | unsupported, null = not checked. */
  barCouncil?: string | null;
  barVerificationStatus?: string | null;
  gstin?: string | null;
  addressLine?: string | null;
  pincode?: string | null;
  /** Bytes of uploaded files held by the user's firm (the user's own for a
   *  solo / free account), and its limit (null = unlimited). */
  storageBytes?: number;
  storageLimitBytes?: number | null;
  /** Two-step login is set up (users list only). */
  mfaEnrolled?: boolean;
  /** Internal / test (lib/internal-accounts): left out of every user number. Users list only. */
  internal?: boolean;
  internalReason?: 'superadmin' | 'sales_team' | 'company_email' | 'test_list' | 'firm' | null;
  /** Latest of last_seen_at, AI use and active days (tracking started 29 Dec 2026). Users list only. */
  lastActiveAt?: string | null;
  /** lastActiveAt is a day-only record: show the day, not a time. Users list only. */
  lastActiveDayOnly?: boolean;
  /** The firm's one status (lib/firm-status) and plan name, for the Plan column. Users list only. */
  firmStatus?: FirmCustomerStatus | null;
  firmStatusLabel?: string | null;
  planName?: string | null;
}

// ---- Self-serve billing (Razorpay, migrations 0096 + 0105 + 0107) --------------------

/** Plans offered at sign-up and on the in-app plan page (pricing v5).
 *  `free` is the free launch plan (existing accounts only, till 1 Jun 2027);
 *  v4 (`sanad` ... `partners`) and pre-v4 (`solo` / `practice` / `firm`) ids are
 *  kept for old rows and invoices, never sold. */
export type BillingPlanId = 'free' | 'advocate' | 'chambers' | 'law_firm' | 'enterprise'
  | 'sanad' | 'vakalat' | 'brief' | 'associates' | 'partners' | 'solo' | 'practice' | 'firm';
export type BillingCycle = 'monthly' | 'annual';
/** Plans that can be bought online. */
export type PaidPlanId = 'advocate' | 'chambers' | 'law_firm';

export interface BillingPlan {
  id: BillingPlanId;
  name: string;
  for: string;
  /** What the plan's name means (v4 glossary), one line. */
  meaning: string;
  /** Rupees per month (GST as `gst` says); 0 = free, null = quote. */
  monthlyInr: number | null;
  /** Rupees per year when billed yearly. */
  annualInr: number | null;
  /** Shown under the price. */
  note: string;
  features: string[];
  /** Can be bought online right now. */
  purchasable: boolean;
  /** AI credits a month, one shared pool (1 credit = one 400-word page); null = custom. */
  pagesPerMonth: number | null;
  /** Whether the shown price includes 18% GST; null = no price shown. */
  gst: 'inclusive' | 'exclusive' | null;
  /** Advocate seats included (a fixed cap); null = custom. */
  advocates?: number | null;
  /** Munshi (clerk) seats that can be added to this plan. */
  munshi?: { monthlyInr: number; annualInr: number; max: number };
}

export interface BillingStateResponse {
  plans: BillingPlan[];
  /** Brief Packs on offer (one-time credit top-ups). */
  packs: BriefPack[];
  current: {
    planTier: FirmPlanTier | null;
    planStatus: BillingStatus | null;
    freePlan: boolean;
    trialEndsAt: string | null;
    renewsAt: string | null;
    billingCycle: BillingCycle | null;
    selectedPlan: BillingPlanId | null;
    /** True once a Razorpay subscription is attached. */
    subscribed: boolean;
    /** Advocate seats the firm has paid for. */
    seats: number;
    /** Munshi (clerk) seats the firm has paid for. */
    munshiSeats: number;
  };
  /** Online payment set up on the server. */
  paymentsEnabled: boolean;
  /** Only the firm owner can buy or change the plan. */
  canManage: boolean;
  /** The owner's test WhatsApp number (SIGNUP_TEST_PHONES): plans apply
   *  without any payment (owner 2026-12-25). */
  noPayment?: boolean;
  /** A payment from the latest checkout arrived with an amount that does not
   *  match the order: nothing was applied and DifAi is checking it by hand.
   *  The return-from-payment screens say so instead of waiting for ever. */
  paymentReview?: { at: string } | null;
}

export interface BillingCheckoutRequest {
  plan: PaidPlanId;
  cycle: BillingCycle;
  /** Munshi (clerk) seats to add, 0-4. */
  munshi?: number;
  /** Owner's ₹1 test code; only accepted for allow-listed accounts. */
  coupon?: string;
}

/** GET /me/ai-quota: drafts used this cycle against the advocate's limit. */
export interface AiQuotaStatus {
  cap: number;
  used: number;
  remaining: number;
  cycleStart: string;
  cycleEnd: string;
  planTier: FirmPlanTier | null;
}

/** A GST tax invoice DifAi (Sirah Digital) issued for a subscription charge. */
export interface SubscriptionInvoice {
  id: string;
  invoiceNo: string;
  issuedAt: string;
  plan: string;
  cycle: string;
  seats: number;
  munshiSeats: number;
  /** Amount charged, GST included. */
  totalInr: number;
  taxInr: number;
  /** Sent to the owner's WhatsApp (invoice-whatsapp.md); null = not (yet). */
  whatsappSentAt?: string | null;
  /** Why the WhatsApp send failed or was skipped. */
  whatsappError?: string | null;
}

export type BillingEventKind =
  | 'signup' | 'checkout_started' | 'subscription_active' | 'renewed'
  | 'plan_changed' | 'payment_failed' | 'on_hold' | 'cancelled' | 'expired' | 'pack_bought'
  /** Paid, but not the amount ordered: nothing granted, held for review (migration 0140). */
  | 'payment_mismatch'
  /** Free (complimentary) account given / ended from the admin, always ₹0 (migration 0147). */
  | 'complimentary' | 'complimentary_ended';

/** Brief Packs: one-time AI credit top-ups, valid 12 months (pricing v4 draft). */
export type BriefPackId = 'pack_25' | 'pack_60' | 'pack_130' | 'pack_330';
export interface BriefPack {
  id: BriefPackId;
  credits: number;
  /** Price, GST extra. */
  priceInr: number;
  /** Can be bought online right now. */
  purchasable: boolean;
}

/** One row of the superadmin Billing page. */
export interface AdminBillingEvent {
  id: ID;
  kind: BillingEventKind;
  plan: string | null;
  cycle: string | null;
  amountInr: number | null;
  createdAt: string;
  firmId: ID;
  firmName: string | null;
  userId: ID | null;
  userName: string | null;
  email: string | null;
  phone: string | null;
  /** The firm's plan right now, to see whether a checkout turned into a sale. */
  planTier: FirmPlanTier | null;
  planStatus: BillingStatus | null;
  freePlan: boolean;
  /** Exact amount in paise (amountInr is whole rupees). */
  amountPaise?: number | null;
  /** payment_mismatch: what the order should have been paid. */
  expectedPaise?: number | null;
  /** Free-text detail (e.g. what a payment_mismatch was). */
  note?: string | null;
}

export interface AdminBillingSummary {
  payingFirms: number;
  mrrInr: number;
  /** Firms on a 14-day trial that ends within 7 days. */
  trialsEndingSoon: number;
  /** Opened the payment page in the last 30 India days and are not paying now (no free account,
   *  internal left out): one per firm, the Billing "Opened payment page" chip's rule. */
  abandonedCheckouts: number;
  /** Payments with the wrong amount held for review (last 30 days). */
  paymentsToReview?: number;
  /** Sign-ups by chosen plan (firms.selected_plan, 'none' = not picked), the last 30 India days:
   *  the one sign-up set (lib/signups), so it adds up to the Overview "Sign-ups". */
  signupsByPlan: Record<string, number>;
  /** Free (complimentary) accounts now: never counted as paying (migration 0147). */
  complimentaryFirms?: number;
  /** Paid plans that end in the next 7 days (renewal due). */
  renewalsDue?: number;
  /** Paid plans that ran out (renewal day passed) in the last 30 India days and were not renewed
   *  (lib/plans-ended, review round 5): the same rule as Billing step 6. */
  endedRecently?: number;
}

/** POST /onboarding/complete - the plan and practice details picked on
 *  /onboarding after the account is created. */
export interface OnboardingCompleteRequest {
  /** A paid plan. `free` is accepted only from a free-launch account. */
  plan: 'free' | PaidPlanId;
  /** Munshi (clerk) seats to add (0-4). */
  munshi?: number;
  /** Owner's ₹1 test code; only accepted for allow-listed accounts. */
  coupon?: string;
  /** Advocates: State Bar Council id (apps/api/src/lib/bar-councils.ts). */
  barCouncil?: string;
  cycle?: BillingCycle;
  /** Individual plans: advocate or law student. */
  kind?: 'advocate' | 'student';
  firm?: string;
  enrolment?: string;
  primaryCourt?: string;
  practiceAreas?: string;
  city?: string;
  state?: string;
  college?: string;
  studyYear?: string;
  teamSize?: string;
  /** Verification step. */
  idDocumentType?: 'bar_council_id' | 'enrolment_certificate' | 'student_id' | 'aadhaar' | 'pan';
  idDocumentNumber?: string;
  /** Storage keys from POST /onboarding/upload. */
  idDocumentKey?: string;
  logoKey?: string;
  gstin?: string;
  addressLine?: string;
  pincode?: string;
}

export interface OnboardingCompleteResponse {
  user: User;
  /** Paid plan: the Razorpay payment page to open next. */
  checkoutUrl?: string;
  /** Paid plan when the payment page could not be opened; pay later from Plan & Billing. */
  checkoutError?: string;
}

/** Practice + verification details, asked after payment on /finish-profile
 *  (owner 2026-12-25: plan -> payment straight away). Same columns as the
 *  onboarding steps, shown in the superadmin user details. */
export type OnboardingProfileRequest = Pick<OnboardingCompleteRequest,
  'firm' | 'enrolment' | 'primaryCourt' | 'practiceAreas' | 'city' | 'state' | 'college' | 'studyYear' | 'teamSize'
  | 'idDocumentType' | 'idDocumentNumber' | 'idDocumentKey' | 'gstin' | 'addressLine' | 'pincode'>;

export interface OnboardingProfile extends Omit<OnboardingProfileRequest, 'idDocumentKey'> {
  accountType: 'advocate' | 'student' | 'firm' | null;
  hasIdDocument: boolean;
  /** False for a self sign-up owner who has not given an ID document number yet. */
  complete: boolean;
}

/** One superadmin switch for the free launch plan. */
export interface FreePlanSwitchState {
  key: 'team_chat' | 'analytics' | 'limitation' | 'co_counsel';
  label: string;
  description: string;
  enabled: boolean;
  updatedAt: string | null;
}

export type AuditAction =
  | 'firm.create'
  | 'firm.update'
  | 'firm.suspend'
  | 'firm.reactivate'
  | 'firm.delete'
  | 'firm.plan.update'
  | 'firm.flags.update'
  | 'firm.branding.update'
  | 'user.update'
  | 'user.suspend'
  | 'user.reactivate'
  | 'user.delete'
  | 'user.password_reset'
  // Two-step login (review item 18): a superadmin or the server script
  // cleared it (reset), or the user turned their own off (disable).
  | 'user.mfa.reset'
  | 'user.mfa.disable'
  | 'user.impersonate.start'
  | 'user.impersonate.end'
  | 'superadmin.grant'
  | 'superadmin.revoke'
  | 'template.create'
  | 'template.update'
  | 'template.delete'
  | 'free_plan.switch.update'
  | 'firm.credits.grant'
  | 'firm.ai.paused'
  | 'firm.custom_plan.set'
  | 'firm.plan.extend'
  // Internal / test account switch (admin accuracy, migration 0162).
  | 'firm.internal'
  // Internal / test lead and demo booking switches (admin accuracy, migration 0162).
  | 'lead.internal' | 'demo.internal'
  // Review round 5: Demo requests status changed by a person (payload status, before).
  | 'demo.status'
  | 'firm.land_records.set'
  | 'invoice.whatsapp.resend'
  // Terms + Privacy PDF by email, "Send again" (legal-pack-email.md).
  | 'legal_pack.resend'
  // Free (complimentary) accounts (complimentary-accounts.md).
  | 'firm.complimentary.grant' | 'firm.complimentary.update' | 'firm.complimentary.end'
  // Sales pipeline (sales-pipeline.md).
  | 'sales.lead.create' | 'sales.lead.update' | 'sales.lead.delete' | 'sales.stage' | 'sales.message.send'
  // Review round 5: a call logged on a lead (payload outcome).
  | 'sales.contact.log'
  | 'sales.rule.create' | 'sales.rule.update' | 'sales.rule.delete'
  | 'sales.template.create' | 'sales.template.update' | 'sales.template.delete' | 'sales.template.test' | 'sales.template.submit'
  | 'sales.flow.create' | 'sales.flow.update' | 'sales.flow.delete' | 'sales.flow.start' | 'sales.flow.stop' | 'sales.flow.test'
  | 'sales.settings.update'
  // Sales team (sales-team.md): a rep or manager opened a lead's full phone number.
  | 'sales.phone.reveal'
  // Sales team staff (sales-team.md).
  | 'sales.staff.create' | 'sales.staff.update' | 'sales.staff.invite' | 'sales.staff.pause' | 'sales.staff.resume' | 'sales.staff.remove'
  | 'platform.land_records.set'
  | 'user.credit_cap.set'
  | 'firm.ai.resumed'
  | 'platform.ai.paused'
  | 'platform.ai.resumed'
  | 'platform.ai_spend.settings'
  | 'platform.meta_ads.settings'
  // Tenant-scoped CRUD audit actions.
  | 'case.create'      | 'case.update'      | 'case.delete' | 'case.restore' | 'case.transition' | 'case.sync_from_ecourts' | 'case.ecourts_attach'
  // Case visibility (migration 0144).
  | 'case.people.add' | 'case.people.remove' | 'case.private.set' | 'firm.case_visibility.set'
  | 'case.pipeline.node.add'  | 'case.pipeline.node.update'  | 'case.pipeline.node.delete'
  | 'case.pipeline.edge.add'  | 'case.pipeline.edge.update'  | 'case.pipeline.edge.delete'
  | 'case.application.create' | 'case.application.update'    | 'case.application.delete'
  | 'client.create'    | 'client.update'    | 'client.delete'
  | 'invoice.create'   | 'invoice.update'   | 'invoice.delete' | 'invoice.mark_paid'
  | 'expense.create'   | 'expense.update'   | 'expense.delete'
  | 'lead.create'      | 'lead.update'      | 'lead.delete' | 'lead.stage.update' | 'lead.retain'
  | 'hearing.create'   | 'hearing.update'   | 'hearing.delete'
  | 'document.create'  | 'document.update'  | 'document.delete' | 'document.restore' | 'document.purge'
  | 'matter.notes.create' | 'matter.notes.update' | 'matter.notes.delete' | 'matter.notes.assign_left_behind' | 'matter.notes.view_left_behind'
  // Matter Intelligence (migration 0041). `ingest` covers both upload and
  // pull-from-existing-documents; the targetType + payload distinguish.
  | 'matter.intelligence.ingest'
  | 'matter.intelligence.summarise'
  | 'matter.intelligence.brief.regenerate'
  | 'matter.intelligence.chat.message'
  | 'matter.intelligence.remove'
  | 'limitation.create'| 'limitation.update'| 'limitation.delete'
  // Client portal - actor is the portal client (actor_user_id is null;
  // payload carries `actorKind: 'portal_client'` and the client id).
  | 'portal.session.created'
  | 'portal.session.signed_out'
  | 'portal.dashboard.viewed'
  | 'portal.matter.viewed'
  | 'portal.document.viewed'
  | 'portal.document.acknowledged'
  | 'portal.message.sent'
  | 'portal.message.read'
  | 'portal.profile.viewed'
  | 'portal.profile.updated'
  | 'portal.dsr.forget_me_requested'
  // Firm-side portal administration (actor is a firm user).
  | 'portal.client.enabled'
  | 'portal.client.disabled'
  | 'portal.client.password_reset'
  | 'portal.document.shared'
  | 'portal.document.unshared'
  | 'portal.document.ack_required'
  | 'portal.document.ack_cleared'
  | 'portal.matter.visibility.updated'
  | 'portal.message.firm_sent'
  | 'portal.message.firm_read'
  // Title Reports (migration 0050). State transitions, AI runs, and PDF
  // exports all write a row; payload carries the target row id + before/after.
  | 'title_report.create'
  | 'title_report.update'
  | 'title_report.delete'
  | 'title_report.transition'
  | 'title_report.ai.run'
  | 'title_report.export'
  | 'title_report.document.upload'
  | 'title_report.document.extract';

export type AuditTargetType =
  | 'firm' | 'user' | 'template' | 'platform'
  | 'demo_request'
  | 'case' | 'client' | 'invoice' | 'lead' | 'hearing' | 'document' | 'limitation'
  | 'expense'
  | 'case_note'
  | 'portal_session' | 'portal_message'
  // Matter Intelligence (migration 0041).
  | 'matter_document' | 'matter_brief' | 'matter_chat_thread'
  // Title Reports (migration 0050).
  | 'title_report';

export interface AuditLogEntry {
  id: ID;
  actorUserId: ID;
  actorEmail: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: ID | null;
  /** Free-form structured payload (before/after, reason, etc.). */
  payload: Record<string, unknown> | null;
  createdAt: string;
  /** Admin audit page only: the firm / user / template name behind targetId. */
  targetName?: string | null;
  /** Admin audit page only: the firm of a user target. */
  targetFirmName?: string | null;
  /** Admin audit page only: the actor's name. */
  actorName?: string | null;
}

export type TemplateScope = 'platform' | 'firm';

export interface DocumentTemplate {
  id: ID;
  name: string;
  slug: string;
  scope: TemplateScope;
  /** Required when scope = 'firm', null for platform-wide templates. */
  firmId: ID | null;
  body: string;
  updatedAt: string;
}

/** Result of starting an impersonation session. The token is a JWT bearing
 *  the target user's identity AND an `actAs` claim referencing the admin. */
export interface ImpersonationGrant {
  token: string;
  user: User;
  /** ISO timestamp when this grant expires. */
  expiresAt: string;
  /** The admin who started the session - for the banner & end-session call. */
  originalAdminId: ID;
}

/** Aggregate KPIs for the /admin home dashboard. */
export interface PlatformStats {
  firms: { total: number; active: number; suspended: number };
  /** Firms with no users at all, left out of `firms` (optional for older API builds). */
  noUserFirms?: number;
  /** Internal / test firms, left out of `firms` (optional for older API builds). */
  internalFirms?: number;
  users: { total: number; active: number; superadmins: number };
  /** Sum of mrrInr across all active firms. */
  mrrInr: number;
  /** Active matters across the platform. */
  caseCount: number;
  /** Recent audit entries (last 10) for the home feed. */
  recentAudit: AuditLogEntry[];
  /** Last-30-day AI token usage summary for the dashboard cards. Optional so
   *  older API builds (and demo mode without a DB) can omit it. */
  aiUsage?: AiUsageSummary;
}

// --- AI token usage (superadmin dashboard) ---------------------------------

/** Which AI feature consumed the tokens. Mirrors ai_token_usage.feature. */
export type AiUsageFeature =
  | 'drafting'
  | 'matter_chat'
  | 'diary_assistant'
  | 'draft_extract'
  | 'matter_intel'
  | 'mock_arguments'
  | 'review'
  | 'title_report'
  | 'laws_search';

/** Headline totals for a time range. Costs are ESTIMATES from a static price
 *  map (see apps/api/src/lib/ai-pricing.ts) - surfaced as approximate. */
export interface AiUsageSummary {
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  estCostUsd: number;
  estCostInr: number;
}

export interface AiUsageByFeature {
  feature: AiUsageFeature;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  estCostUsd: number;
  /** Same cost in ₹ at the API's one USD→INR rate. */
  estCostInr: number;
}

export interface AiUsageByFirm {
  firmId: ID | null;
  firmName: string;
  tokensIn: number;
  tokensOut: number;
  totalTokens: number;
  estCostUsd: number;
  /** Same cost in ₹ at the API's one USD→INR rate. */
  estCostInr: number;
}

export interface AiUsageTrendPoint {
  /** YYYY-MM-DD (UTC day bucket). */
  day: string;
  tokensIn: number;
  tokensOut: number;
}

/** Full payload for GET /admin/ai-usage. */
/** Drafting quality per doc type (compose_outcomes): drafted body vs plain skeleton. */
export type ComposeReasonKind = 'dropped' | 'unlocated' | 'reply_drift' | 'empty' | 'unavailable' | 'splice';
export interface ComposeQualityRow {
  docType: string;
  total: number;
  composed: number;
  /** composed / total, 0..1 */
  composedRate: number;
  byReason: Partial<Record<ComposeReasonKind, number>>;
  avgRemoved: number;
  avgCited: number;
  repaired: number;
}
export interface AdminComposeQualityResponse {
  rows: ComposeQualityRow[];
}

/** GET /land-records/access (land-records-tn-gate). */
export interface LandAccess {
  status: 'available' | 'coming_soon' | 'state_required' | 'disabled';
  /** The advocate's state from their profile, if any. */
  state: string | null;
}

/** GET /admin/business (admin-firm-360): paid plans now, by plan. */
export interface AdminBusinessOverview {
  /** Ex-GST ₹ a month from plans paid for and still running. */
  mrrInr: number;
  arrInr: number;
  planMix: Array<{ plan: string; label: string; firms: number; paidFirms: number; mrrInr: number }>;
  endingSoon: Array<{ firmId: ID; name: string; plan: string; renewsAt: string }>;
  /** Picked a paid plan at sign-up, never paid (older than 30 minutes). */
  stuckSignups: Array<{ firmId: ID; name: string; plan: string; createdAt: string; ownerEmail: string | null }>;
  /** Free (complimentary) accounts now, counted apart from paid plans. */
  complimentaryFirms?: number;
  /** Active internal / test firms left out of every row above (optional for older API builds). */
  internalFirms?: number;
  /** Firms with no users at all, left out of every row above. */
  noUserFirms?: number;
  /** Suspended firms (not internal, with users), left out of the plan table. Optional for older API builds. */
  suspendedFirms?: number;
}

/** GET /admin/business/funnel (activation-funnel): firms by sign-up week (IST, Monday), newest first. */
export interface AdminActivationFunnel {
  weeks: Array<{
    /** Monday of the sign-up week, YYYY-MM-DD (IST). */
    weekStart: string;
    signedUp: number;
    paid: number;
    /** At least one draft, ever. */
    firstDraft: number;
    /** Paid firms whose days 7–14 after first payment are over (the week-2 denominator). */
    week2Due: number;
    /** Of week2Due: a draft, case, task or diary entry created in days 7–14. */
    activeWeek2: number;
    /** Paid two or more times (renewed or changed plan). */
    paidAgain: number;
  }>;
}

export interface AdminFirmPayments {
  events: Array<{ id: ID; kind: string; plan: string | null; cycle: string | null; provider: string; providerRef: string | null;
    note: string | null; amountInr: number | null; createdAt: string;
    /** Plain words, the billing ledger's label ("Opened the payment page", "Paid · plan started", "Simulated (test)"). Optional for older API builds. */
    label?: string;
    /** "Advocate · monthly", the billing ledger's plan name. */
    planLabel?: string | null;
    /** One amount, GST included (like the billing timeline and ledger). */
    amountInclGstInr?: number | null;
    /** A payment of money (paid, failed, wrong amount): only then "Paid via" means something. */
    isPayment?: boolean;
    /** "Razorpay", "Recorded by hand", "Simulated (test)". */
    paidVia?: string | null }>;
  invoices: SubscriptionInvoice[];
}

export interface AdminFirmLedgerPage {
  items: Array<{ id: ID; action: string; credits: number; kind: string; userName: string | null; createdAt: string }>;
  /** Pass as `before` for the next page; null = last page. */
  next: string | null;
}

/** GET /admin/ai-usage/users (admin-per-user-usage). */
export interface AdminAiUsageUser {
  userId: ID; name: string; email: string | null; role: string | null;
  firmId: ID | null; firmName: string | null;
  calls: number; tokensIn: number; tokensOut: number;
  estCostUsd: number; estCostInr: number;
  /** Credits spent in the window, net of refunds. */
  creditsUsed: number;
  topFeature: AiUsageFeature | null;
  /** Monthly credit cap set by DifAi; null = none. */
  creditCapMonth: number | null;
}

/** GET /admin/ai-spend (admin-ai-spend-guard). */
export interface AdminAiSpend {
  budgetUsd: number | null;
  alertPcts: number[];
  autopause: boolean;
  monthStart: string;
  paused: boolean;
  provider: { usd: number; asOf: string | null } | null;
  providerError: string | null;
  estimate: { usd: number; inr: number };
  /** The API's one USD→INR rate (lib/ai-pricing USD_INR); the page converts $ figures with it. */
  usdInr: number;
  usedPct: number | null;
}

export interface AdminAiUsageResponse {
  /** Inclusive start / exclusive end of the window, ISO-8601. */
  rangeStart: string;
  rangeEnd: string;
  totals: AiUsageSummary;
  /** The API's one USD→INR rate (lib/ai-pricing USD_INR). */
  usdInr: number;
  byFeature: AiUsageByFeature[];
  byFirm: AiUsageByFirm[];
  /** One point per India day. */
  trend: AiUsageTrendPoint[];
  /** Internal / test accounts' use is in the numbers above (false = left out, the default). Optional for older API builds. */
  includeInternal?: boolean;
  /** What was left out for internal / test accounts (zero when included). */
  internalLeftOut?: AiUsageSummary;
}

export interface AdminCreateFirmRequest {
  name: string;
  seats: number;
  plan: FirmPlanTier;
  /** Bootstrap Firm Admin (spec §3.1). Email is required so the tenant has an
   *  active admin from the moment it exists. */
  adminEmail: string;
  /** Falls back to the email's local part when omitted. */
  adminName?: string;
  /** When omitted the API generates a one-time password and returns it on the
   *  response so the platform operator can hand it off out-of-band. */
  adminPassword?: string;
}

/** Response shape for `POST /admin/firms`: the created firm plus the bootstrap
 *  admin's identity. `tempPassword` is populated only when the API generated
 *  the password - never echoed back when the operator supplied one. */
export interface AdminCreateFirmResponse {
  firm: FirmSummary;
  admin: {
    id: ID;
    email: string;
    name: string;
    /** Plaintext one-time password - present iff the API generated it. */
    tempPassword?: string;
  };
}

export interface AdminUpdateFirmRequest {
  name?: string;
  seats?: number;
  status?: FirmStatus;
}

export interface AdminUpdatePlanRequest {
  tier?: FirmPlanTier;
  status?: BillingStatus;
  mrrInr?: number;
  renewsAt?: string | null;
  /** Free launch plan on/off (migration 0095). Turn off when converting a
   *  free account to paid. */
  freePlan?: boolean;
  /** Custom AI credits a month for an Enterprise quote (half credits);
   *  null = back to the plan's own allowance. */
  creditAllowance?: number | null;
}

export interface AdminUpdateFlagsRequest {
  flags: Array<{ module: FeatureModule; enabled: boolean }>;
}

export interface AdminUpdateBrandingRequest {
  displayName?: string;
  logoUrl?: string | null;
  accentColor?: string | null;
}

export interface AdminUpdateUserRequest {
  role?: string;
  status?: UserStatus;
  isSuperadmin?: boolean;
  firmId?: ID | null;
}

export interface AdminCreateTemplateRequest {
  name: string;
  slug: string;
  scope: TemplateScope;
  firmId?: ID | null;
  body: string;
}

export interface AdminUpdateTemplateRequest {
  name?: string;
  body?: string;
}

export interface AuditLogQuery {
  actorUserId?: ID;
  targetType?: AuditTargetType;
  targetId?: ID;
  action?: AuditAction;
  /** Pagination - newest first. */
  limit?: number;
  offset?: number;
}

// ---- RBAC: roles, practice groups, features (spec §4-§6) ------------------

export type FeatureDomain =
  | 'baseline'
  | 'drafting'
  | 'review'
  | 'esign'
  | 'matter'
  | 'client'
  | 'admin'
  | 'reports';

/** A feature key from the platform catalog (e.g. 'drafting.ai', 'admin.users'). */
export type FeatureKey = string;

export interface FeatureCatalogItem {
  key: FeatureKey;
  name: string;
  description: string;
  domain: FeatureDomain;
  /** True iff every active user has this regardless of role/plan (spec §5.1). */
  defaultBaseline: boolean;
}

/** A system or firm-scoped role.
 *  - System roles: firmId === null and isSystem === true (the 8 from spec §4.1).
 *  - Custom roles: firmId !== null, scoped to one tenant. */
export interface Role {
  id: ID;
  firmId: ID | null;
  name: string;
  description: string | null;
  isSystem: boolean;
  baseRoleId: ID | null;
  /** Number of users currently assigned this role. */
  userCount: number;
}

export interface PracticeGroup {
  id: ID;
  firmId: ID;
  name: string;
  leadUserId: ID | null;
  archivedAt: string | null;
  memberCount: number;
}

export interface CreatePracticeGroupRequest {
  name: string;
  leadUserId?: ID | null;
}

export interface UpdatePracticeGroupRequest {
  name?: string;
  leadUserId?: ID | null;
  archived?: boolean;
}

/** Resolved feature set for the current session - returned by GET /me/features. */
export interface MeFeaturesResponse {
  /** All features the user CAN exercise, after the 3-layer resolver runs. */
  features: FeatureKey[];
  /** Convenience: the user's role at the moment the resolver ran. */
  role: Pick<Role, 'id' | 'name' | 'isSystem'> | null;
  /** Convenience: the firm's plan tier. */
  plan: UserPlan | null;
}

/** A firm-admin-scoped user shape used by the /firm/users endpoint. Distinct
 *  from `AdminUserSummary`: tenant-scoped (no platform-wide stats), role
 *  surfaced as the structured object instead of a freeform string. */
export interface FirmManagedUser {
  id: ID;
  name: string;
  email: string;
  status: UserStatus;
  isSuperadmin: boolean;
  /** Resolved role (system or custom). null only during legacy migration. */
  role: Pick<Role, 'id' | 'name' | 'isSystem'> | null;
  /** Practice group attachment, if any. */
  practiceGroup: Pick<PracticeGroup, 'id' | 'name'> | null;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface FirmUpdateUserRequest {
  roleId?: ID;
  practiceGroupId?: ID | null;
  status?: UserStatus;
}

/** Direct user-creation request from a Firm Admin - bypasses the email/link
 *  flow when the admin already knows the credentials. Mirrors `AdminCreateFirmRequest`'s
 *  bootstrap-admin shape so the same Name@123 fallback applies. */
export interface FirmCreateUserRequest {
  email: string;
  /** Falls back to a name derived from the email's local part when omitted. */
  name?: string;
  /** Role ID; must reference a system role or a custom role belonging to the
   *  same firm. The server enforces this. */
  roleId: ID;
  /** Optional initial practice-group attachment. */
  practiceGroupId?: ID | null;
  /** Optional. When omitted the API generates `${FirstName}@123` and returns
   *  it on the response so the admin can hand it off out-of-band. */
  password?: string;
}

export interface FirmCreateUserResponse {
  user: FirmManagedUser;
  /** Plaintext password - present only when the API generated it. */
  tempPassword?: string;
}

// ---- Clause bank ----------------------------------------------------------

export interface Clause {
  id: ID;
  /** Free-text category, e.g. "Indemnity" or "Force Majeure". */
  category: string;
  title: string;
  description: string;
  /** Full clause text - the thing that gets pasted into a draft. */
  body: string;
  /** Times the clause has been copied/used. Server-tracked. */
  uses: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateClauseRequest {
  category: string;
  title: string;
  description: string;
  body: string;
}

export interface UpdateClauseRequest {
  category?: string;
  title?: string;
  description?: string;
  body?: string;
}

export interface ImportClausesRequest {
  /** Each item must include the same fields as a single create. */
  items: CreateClauseRequest[];
}

export interface ImportClausesResult {
  inserted: number;
  skipped: number;
}

// ---- Clients --------------------------------------------------------------

export type ClientType = 'Individual' | 'Corporate' | 'Govt';
export type ClientStatus = 'active' | 'inactive' | 'prospect';

export interface Client {
  id: ID;
  name: string;
  type: ClientType;
  status: ClientStatus;
  /** ISO date YYYY-MM-DD or empty. */
  lastContact: string;
  /** Number of currently-open matters for this client (computed). */
  mattersOpen: number;
  /** Optional contact email. Required to grant the client portal access. */
  email?: string;
  /** Firm-side toggle: when true, this client may sign in to the portal. */
  portalEnabled?: boolean;
}

// ---- Client portal --------------------------------------------------------

// ---- Portal dashboard / matter detail / messages --------------------------

/** Pipeline summary that travels with a Case or PortalCaseSummary. The
 *  canonical stage list is per matter-type; `currentIndex` is -1 when the
 *  stored `stage` value doesn't match the catalog (legacy free-text drift).
 *
 *  Legacy shape — superseded by `CasePipelineGraph` (migration 0054). Kept on
 *  the wire during rollout so the portal stepper keeps rendering until it
 *  switches to the graph. */
export interface CasePipeline {
  kind: 'civil' | 'criminal' | 'consumer' | 'writ' | 'default';
  stages: string[];
  currentIndex: number;
}

// ---- Per-case pipeline graph (migration 0054) -----------------------------
// Each matter owns its own directed graph of stages. `status` carries the
// progression; several nodes may be `active` at once when branches run in
// parallel. Positions persist the builder layout.

export type PipelineNodeStatus = 'pending' | 'active' | 'done' | 'skipped';

export interface PipelineNode {
  id: ID;
  caseId: ID;
  label: string;
  status: PipelineNodeStatus;
  /** Canvas coordinates persisted from the builder. */
  x: number;
  y: number;
  /** Seed ordinal; tiebreak for layout + primary-stage selection. */
  position: number;
  /** Optional link to a case application this node represents. */
  applicationId?: ID | null;
}

export interface PipelineEdge {
  id: ID;
  caseId: ID;
  fromNodeId: ID;
  toNodeId: ID;
  /** Free-text guard such as "if allowed" / "on dismissal". */
  conditionLabel?: string | null;
}

export interface CasePipelineGraph {
  nodes: PipelineNode[];
  edges: PipelineEdge[];
}

// ---- Case applications (migration 0054) -----------------------------------
// First-class child entities: interim applications, appeals, execution, review,
// bail. Many per matter, each with its own status lifecycle — distinct from the
// main pipeline progression.

export type ApplicationKind = 'ia' | 'appeal' | 'execution' | 'review' | 'bail' | 'other';
export type ApplicationStatus = 'pending' | 'allowed' | 'dismissed' | 'withdrawn' | 'disposed';

export interface CaseApplication {
  id: ID;
  caseId: ID;
  kind: ApplicationKind;
  /** Registry number / label, e.g. "IA 412/2024". */
  label?: string | null;
  /** Nature of the application, e.g. "Stay", "Condonation of delay". */
  appType?: string | null;
  /** ISO date (YYYY-MM-DD). */
  filedOn?: string | null;
  status: ApplicationStatus;
  /** ISO date of the disposing order; null while pending. */
  orderOn?: string | null;
  notes?: string | null;
  position: number;
  source: 'manual' | 'ecourts';
  /** Firm-side toggle: surface this application in the client portal. */
  visibleToPortal?: boolean;
}

/** One row on the unified matter timeline. Stage transitions, hearings,
 *  documents, and notes are merged into this shape and sorted newest-first. */
export interface MatterTimelineEvent {
  id: string;
  /** ISO timestamp. */
  at: string;
  kind: 'stage' | 'hearing' | 'document' | 'note' | 'application' | 'diary';
  title: string;
  body: string;
  actorName?: string;
  /** kind 'hearing': the hearing row's id and date (YYYY-MM-DD), so the case
   *  page can act on it (e.g. mark it adjourned). */
  hearingId?: string;
  hearingDate?: string | null;
  /** kind 'hearing': set when the hearing was marked adjourned. */
  adjournedTo?: string | null;
}

// ---- Portal profile -------------------------------------------------------

// ---- In-app notification feed (migration 0061) ----------------------------

export type NotificationTone = 'cobalt' | 'sage' | 'amber' | 'vermillion';

/** A server-persisted in-app notification, as returned by GET /notifications.
 *  Mirrors the web notification store's shape so the panel can render it with
 *  no translation layer. */
export interface AppNotification {
  id: ID;
  tone: NotificationTone;
  /** Icon glyph name from the shared UI icon set. */
  icon: string;
  title: string;
  body: string;
  /** App-shell route to open on click (e.g. 'cases'). */
  view: string;
  /** True until the recipient marks it read. */
  unread: boolean;
  /** ISO timestamp. */
  createdAt: string;
}

// ---- Firm-side portal admin -----------------------------------------------

// ---- Limitations calculator -----------------------------------------------

export type LimitationPeriodUnit = 'days' | 'months' | 'years';

export interface LimitationPeriod {
  unit: LimitationPeriodUnit;
  count: number;
}

export interface LimitationFilingType {
  id: string;
  category: string;
  label: string;
  period: LimitationPeriod;
  reference: string;
  triggerLabel: string;
  notes?: string[];
}

export interface LimitationCalculationStep {
  label: string;
  /** ISO YYYY-MM-DD. */
  date: string;
  daysFromTrigger: number;
  notes?: string;
}

export interface LimitationCalculation {
  filingType: LimitationFilingType;
  triggerDate: string;
  deadline: string;
  daysRemaining: number;
  steps: LimitationCalculationStep[];
  warnings: string[];
}

export interface LimitationCalculateRequest {
  filingTypeId: string;
  /** ISO YYYY-MM-DD. */
  triggerDate: string;
  /** NI §138 only: date the drawer received the notice. ISO YYYY-MM-DD. */
  noticeReceivedDate?: string;
}

// ---- Leads ----------------------------------------------------------------

/**
 * Legal-intake pipeline stages, in order:
 *   new          — enquiry received, untriaged
 *   conflict     — conflict-of-interest check in progress (mandatory gate)
 *   consultation — met/scoped the matter, fee estimated
 *   proposal     — engagement letter / fee proposal sent, awaiting signature
 *   won          — retained: client + matter opened
 *   lost         — declined (with a reason)
 * `qualified` is a legacy value kept so pre-existing rows still load; the app
 * treats it as `consultation`.
 */
export type LeadStage =
  | 'new'
  | 'conflict'
  | 'consultation'
  | 'qualified'
  | 'proposal'
  | 'won'
  | 'lost';

/** Conflict-check outcome. '' = not yet checked. */
export type ConflictStatus = '' | 'clear' | 'conflict';

export interface Lead {
  id: ID;
  name: string;
  /** Estimated engagement value in INR (whole rupees). */
  valueInr: number;
  referrer: string;
  stage: LeadStage;
  /** ISO timestamp the lead was captured. */
  capturedAt: string;
  /** Contact (email or phone) — needed to create the client + portal on retain. */
  contact: string;
  /** Practice area / matter type, e.g. "Criminal — Bail", "Civil — Recovery". */
  practiceArea: string;
  /** One-line description of the matter the prospect brought. */
  matterSummary: string;
  /** 0..100 likelihood of retaining; weights the pipeline value. */
  probability: number;
  /** Conflict-of-interest check outcome. */
  conflictStatus: ConflictStatus;
  /** Why the lead was declined (only in the `lost` stage). */
  declineReason: string;
  /** Name of the client created when this lead was retained (audit trail). */
  convertedClient: string;
}

// ---- Invoices -------------------------------------------------------------

export type InvoiceStatus = 'paid' | 'pending' | 'overdue';

export interface Invoice {
  id: ID;
  invoiceNo: string;
  client: string;
  amountInr: number;
  /** ISO date YYYY-MM-DD. */
  issuedDate: string;
  /** ISO date YYYY-MM-DD. */
  dueDate: string;
  /** Stored status, except that a pending invoice past its due date reads as
   *  'overdue' (worked out by the server on every read). */
  status: InvoiceStatus;
  /** The case this invoice bills (migration 0137); null when not linked. */
  caseId?: ID | null;
  /** ISO date YYYY-MM-DD the invoice was marked paid; null otherwise. */
  paidDate?: string | null;
}

// ---- Expenses -------------------------------------------------------------

export type ExpenseStatus = 'pending' | 'approved' | 'billed';

export interface Expense {
  id: ID;
  expenseNo: string;
  /** ISO date YYYY-MM-DD. */
  date: string;
  description: string;
  category: string;
  caseLabel: string;
  amountInr: number;
  status: ExpenseStatus;
  reimbursable: boolean;
  billable: boolean;
  /** Linked matter (migration 0089); null when unlinked / not yet migrated. */
  caseId?: ID | null;
}

// ---- Limitations ----------------------------------------------------------

export interface Limitation {
  id: ID;
  caseLabel: string;
  cnr: string;
  filingType: string;
  forum: string;
  /** ISO date YYYY-MM-DD. */
  deadline: string;
  filedBy: string;
  /** Days remaining vs today (server-computed). */
  daysRemaining: number;
  /** Linked matter (migration 0089); null when unlinked / not yet migrated. */
  caseId?: ID | null;
}

// ---- Diary entries --------------------------------------------------------

export type DiaryKind = 'hearing' | 'judgment' | 'filing';

export interface DiaryEntry {
  id: ID;
  /** ISO date YYYY-MM-DD. */
  date: string;
  /** HH:mm or empty. */
  time: string;
  kind: DiaryKind;
  caseLabel: string;
  cnr: string;
  detail: string;
  forum: string;
  /** The case this entry is filed under (migration 0138). Set when picked on
   *  the form, else filled on the server from one unambiguous case with that
   *  CNR or title. Null when the label names no single live case. */
  caseId?: ID | null;
  /** The bench / presiding judge for this entry. UI labels it "Bench". */
  bench?: string;
  /** ISO date (YYYY-MM-DD) the matter is next posted to. */
  nextHearingDate?: string | null;
  /** When set, remind this many days before `nextHearingDate` (0 = on the
   *  day). Surfaced in-app on the Diary; no email/SMS delivery yet. */
  reminderOffsetDays?: number | null;
  /** Optional attachment — only used for judgment entries today. Filename,
   *  mime and size are returned on the list payload; the base64 body is
   *  returned only by the per-entry detail endpoint to keep the list small. */
  attachmentFileName?: string;
  attachmentMime?: string;
  attachmentSize?: number;
  attachmentBase64?: string;
}

// ---- Diary assistant ------------------------------------------------------
// The Diary assistant turns the court diary into an action-taking helper. It
// has three jobs: parse a natural-language command into a proposed action the
// advocate confirms (it never writes on its own), produce a day/week briefing,
// and read judgment PDFs.

export type DiaryAssistantIntent =
  | 'create_diary_entry'
  | 'create_hearing'
  | 'create_filing_reminder'
  | 'briefing_query'
  | 'unknown';

/** Fields for a proposed diary entry. Mirrors `Omit<DiaryEntry,'id'>` minus the
 *  attachment columns, which the command bar never sets. */
export interface DiaryEntryDraft {
  date: string;
  time: string;
  kind: DiaryKind;
  caseLabel: string;
  cnr: string;
  detail: string;
  forum: string;
}

/** A parsed, NOT-yet-executed action. The UI renders this as an editable
 *  confirmation card; on confirm it calls the existing /diary and /hearings
 *  endpoints. The assistant never mutates data itself. */
export interface DiaryAssistantProposal {
  intent: DiaryAssistantIntent;
  /** One short line summarising what confirming will do. */
  confirmation: string;
  /** Free-text reply for `unknown` (and surfaced on `briefing_query`). */
  message?: string;
  /** Present for every create_* intent. The client rebuilds the optional
   *  calendar-hearing payload from this (edited) draft on confirm. */
  diaryEntry?: DiaryEntryDraft;
  /** Present for briefing_query — the range the user asked about. */
  briefingRange?: 'today' | 'week';
  /** Provider tag, e.g. 'anthropic:claude-sonnet-4-6' or 'fallback:none'. */
  modelUsed: string;
}

export type DiaryBriefingItemKind = 'hearing' | 'judgment' | 'filing' | 'limitation';

export interface DiaryBriefingItem {
  /** ISO date the item falls on (used for grouping/sort). */
  date: string;
  /** HH:mm or ''. */
  time: string;
  kind: DiaryBriefingItemKind;
  /** Matter / case label. */
  title: string;
  /** Purpose / note / filing type. */
  detail: string;
  forum: string;
  /** Days to deadline for `limitation` rows (negative = overdue); null otherwise. */
  daysRemaining: number | null;
}

export interface DiaryBriefing {
  range: 'today' | 'week';
  /** Inclusive ISO window. */
  from: string;
  to: string;
  counts: { hearings: number; judgments: number; filings: number; limitations: number };
  items: DiaryBriefingItem[];
  /** AI narrative digest. Empty when AI is off/blocked — the UI then renders
   *  from `counts`/`items` so the card is never blank. */
  narrative: string;
  modelUsed: string;
}

export interface JudgmentFollowUp {
  title: string;
  rationale: string;
}

export interface JudgmentInsight {
  entryId: ID;
  summary: string;
  /** Ratio decidendi / operative holding. */
  holding: string;
  followUps: JudgmentFollowUp[];
  modelUsed: string;
  /** True when served from the cache (no fresh LLM call). */
  cached: boolean;
}

// ---- Physical documents register -----------------------------------------

export type PhysicalDocStatus =
  | 'in_chambers'
  | 'court_file'
  | 'client'
  | 'co_counsel'
  | 'archive_box'
  | 'lost'
  | 'returned';

export interface PhysicalDocument {
  id: ID;
  /** Optional link to a matter; free-floating documents have a null caseId. */
  caseId: ID | null;
  /** Display label for the matter - denormalised so list views never join. */
  caseLabel?: string;
  /** Physical file/folder/cabinet identifier (barcode or hand-written ref). */
  fileNo: string;
  title: string;
  /** Free-text classifier ("Original deed", "Affidavit"…). */
  docType?: string;
  location: string;
  custodian?: string;
  status: PhysicalDocStatus;
  notes?: string;
  /** YYYY-MM-DD when the document came into the firm's possession. */
  receivedAt?: string;
  /** ISO timestamp when the row was archived (soft delete). */
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePhysicalDocumentRequest {
  caseId?: ID | null;
  caseLabel?: string;
  fileNo: string;
  title: string;
  docType?: string;
  location: string;
  custodian?: string;
  status?: PhysicalDocStatus;
  notes?: string;
  receivedAt?: string;
}

export type UpdatePhysicalDocumentRequest = Partial<CreatePhysicalDocumentRequest>;

// ---- Archive (closed cases with outcome) ---------------------------------

export type CaseOutcome = 'Won' | 'Lost' | 'Settled' | 'Withdrawn';

export interface ArchivedMatter {
  id: ID;
  cnr: string;
  title: string;
  client: string;
  court: string;
  outcome: CaseOutcome;
  /** ISO date YYYY-MM-DD or empty. */
  closedDate: string;
}

// ---- Calendar / cause list / analytics ------------------------------------

export interface CalendarHearing extends Hearing {
  /** ISO date YYYY-MM-DD this hearing falls on. */
  date: string;
}

export interface CalendarWeek {
  /** ISO date of Monday for this week. */
  weekStart: string;
  days: Array<{
    /** ISO date YYYY-MM-DD. */
    date: string;
    weekday: 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
    count: number;
    isToday: boolean;
  }>;
  /** All hearings across the week. */
  hearings: CalendarHearing[];
}

export interface CalendarMonth {
  /** Calendar year (e.g. 2026). */
  year: number;
  /** Calendar month, 1-12. */
  month: number;
  /** ISO date YYYY-MM-01 for the first of the month. */
  monthStart: string;
  /**
   * Every day within the month. Length varies 28-31. `weekdayIndex` is
   * Mon=0..Sun=6 so the client can place the first cell into the right
   * column of a 7-column grid.
   */
  days: Array<{
    date: string;
    weekdayIndex: 0 | 1 | 2 | 3 | 4 | 5 | 6;
    count: number;
    isToday: boolean;
  }>;
  /** All hearings across the month, sorted by date then time. */
  hearings: CalendarHearing[];
}

export interface AnalyticsSummary {
  kpis: {
    activeMatters: number;
    /** Hours billed this calendar month. */
    billableHoursMonth: number;
    /** YTD revenue in INR (whole rupees). */
    revenueYtdInr: number;
    /** Win rate 0-100 over closed-with-outcome cases. */
    winRatePct: number;
    /** Closed-with-outcome cases the win rate is over; 0 = no win rate yet.
     *  Optional: older servers don't send it. */
    decidedMatters?: number;
  };
  /** Stage distribution for currently-active cases. */
  stages: Array<{ label: string; count: number }>;
  /** Trailing 12 months of revenue, oldest first, in lakhs. */
  monthlyRevenue: Array<{ label: string; value: number }>;
}

// ---------------------------------------------------------------------------
// Matter Intelligence (migration 0041)
//
// Document ingestion, per-document AI summaries, matter-level brief, and
// per-matter chat. Mirrors apps/api/src/services/matter-intel.service.ts and
// matter-chat.service.ts.
// ---------------------------------------------------------------------------

/** Where the ingested document came from. */
export type MatterDocumentSource = 'upload' | 'matter_document';

/** Processing lifecycle for an ingested document. */
export type MatterDocumentStatus =
  | 'pending'      // row created, blob in storage, queued for extraction
  | 'extracting'   // pdf-parse / mammoth running
  | 'embedding'    // chunks generated, embedding service in flight
  | 'ready'        // chunks + summary available; chat retrieval will hit
  | 'failed';      // status_error carries the reason

export interface MatterDocumentParty {
  /** Free-form name as it appears in the document. */
  name?: string | null;
  /** Petitioner / Respondent / Complainant / Defendant / Witness / etc. */
  role?: string | null;
}

export interface MatterDocumentKeyDate {
  /** ISO-8601 string when the model could resolve one; else free-form. */
  date?: string | null;
  /** What happened on that date. */
  event?: string | null;
}

export interface MatterDocumentCitation {
  /** Statute name + section, case name + reporter, etc. */
  statute_or_case?: string | null;
  /** Pin-cite / paragraph number / page reference. */
  reference?: string | null;
}

export interface MatterDocument {
  id: ID;
  firmId: ID;
  caseId: ID;
  ingestedBy: ID;
  sourceType: MatterDocumentSource;
  /** When sourceType === 'matter_document', the `documents.id` it was pulled
   *  from. When null, the bytes belong solely to matter-intel. */
  sourceDocumentId: ID | null;
  fileName: string;
  fileSizeBytes: number | null;
  mimeType: string | null;
  /** Storage driver key. For pulled documents this mirrors the original
   *  documents.storage_key so we never copy bytes; for uploads it's the
   *  canonical hash-based path the service writes to. */
  storageRef: string | null;
  /** SHA-256 of the file body. Drives the (case_id, content_hash) idempotency
   *  unique constraint on matter_documents. */
  contentHash: string | null;
  pageCount: number | null;
  status: MatterDocumentStatus;
  statusError: string | null;
  ingestedAt: string;
  updatedAt: string;
}

export interface MatterDocumentSummary {
  id: ID;
  matterDocumentId: ID;
  /** Plain-text classification ('order', 'pleading', 'contract', 'fir',
   *  'statement_161', 'agreement'). Free-form; the UI maps known values onto
   *  chips and falls back to title-case for everything else. */
  documentType: string | null;
  parties: MatterDocumentParty[];
  keyDates: MatterDocumentKeyDate[];
  /** The directions, dispositive clauses, or principal terms — whatever the
   *  document actually *does* rather than what it merely says. */
  operativeContent: string | null;
  citations: MatterDocumentCitation[];
  /** Three-sentence prose summary intended for the brief synthesis input. */
  executiveSummary: string | null;
  /** "anthropic:claude-sonnet-4-6", "xai:grok-4", or "fallback:none" when
   *  AI is disabled in this environment. The UI surfaces a degraded-mode
   *  badge whenever this starts with "fallback:". */
  modelUsed: string;
  generatedAt: string;
}

export interface MatterBriefTimelineEntry {
  date?: string | null;
  event?: string | null;
}

export interface MatterBrief {
  id: ID;
  caseId: ID;
  /** May be null when the previous generator user has since left the firm. */
  generatedBy: ID | null;
  /** Current procedural posture: "PIL at admission stage", "Reply pending
   *  on application u/s 482 BNSS", etc. */
  posture: string | null;
  keyFacts: string[];
  disputedIssues: string[];
  timeline: MatterBriefTimelineEntry[];
  openQuestions: string[];
  modelUsed: string;
  generatedAt: string;
  /** When non-null, a newer brief has been generated and this row is
   *  historical. The current brief is the one with supersededAt === null. */
  supersededAt: string | null;
}

/**
 * A single dated event promoted from a document's AI-extracted key_dates,
 * typed and attributed to its source document — unlike MatterBrief.timeline,
 * which is prose re-synthesized by a second LLM call over per-document
 * summaries and carries no source link. See migration 0075_matter_facts.sql.
 */
export interface MatterFact {
  id: ID;
  caseId: ID;
  matterDocumentId: ID;
  /** Null when the source key_dates entry had no parseable ISO-8601 date. */
  eventDate: string | null;
  eventText: string;
  sourceFileName: string;
  generatedAt: string;
}

export interface MatterChatThread {
  id: ID;
  caseId: ID;
  /** Threads are not shared across users in v1 — every advocate has their
   *  own conversation history per matter. */
  userId: ID;
  title: string | null;
  createdAt: string;
  /** Used as the secondary sort key in the thread switcher. */
  lastMessageAt: string;
}

export interface MatterCitation {
  /** UUID of the matter_documents row this citation points at. The chat UI
   *  resolves this to a clickable pill via useMatterDocument(). */
  matterDocumentId: ID;
  /** 1-based page number (real for PDFs, approximate for DOCX / TXT). */
  page: number;
  /** Up to ~240 chars of the cited chunk. Empty string for citations the
   *  model produced that did not match any retrieved chunk — the UI flags
   *  these as "ungrounded" and warns the advocate to verify. */
  snippet: string;
}

export interface MatterChatMessage {
  id: ID;
  threadId: ID;
  role: 'user' | 'assistant';
  content: string;
  /** Empty for user messages. For assistant messages, parsed out of the
   *  reply via the `[doc:<uuid> p:<n>]` citation contract. Zero-length on
   *  an assistant message means the model could not ground its answer in
   *  the retrieved corpus — the UI surfaces a soft warning. */
  citations: MatterCitation[];
  /** Null for user messages; "anthropic:…", "xai:…", or "fallback:none"
   *  for assistant messages. */
  modelUsed: string | null;
  createdAt: string;
}

/** Streaming-event union emitted by POST /api/matter-chat/threads/:id/messages
 *  (SSE). The route maps each variant to an `event: <type>` SSE frame. */
export type MatterChatStreamEvent =
  | { type: 'user_message';      message: MatterChatMessage }
  | { type: 'delta';             text: string }
  | { type: 'assistant_message'; message: MatterChatMessage }
  | { type: 'error';             message: string };

// ---- Title Reports (migration 0050) ---------------------------------------
//
// Title Investigation Report (TIR): advocate-prepared certification of
// marketability of title to immovable property, addressed to a bank / NBFC /
// buyer. Wizard-driven authoring; AI-assisted defect analysis + opinion
// synthesis; PDF export on firm letterhead.
//
// The hydrated tree (TitleReportFull) is the shape returned by
// GET /api/title-reports/:id and consumed by every wizard step.

export type TitleReportStatus =
  | 'draft' | 'in_review' | 'finalised' | 'issued' | 'withdrawn';

export type TitleReportApplicantType = 'buyer' | 'owner' | 'borrower';

export type TitleReportOpinionVerdict =
  | 'pending' | 'clear' | 'clear_with_conditions' | 'not_clear';

export type TitleReportChainLinkType =
  | 'sale' | 'gift' | 'partition' | 'settlement' | 'will' | 'inheritance'
  | 'decree' | 'lease' | 'mortgage_release' | 'other';

export type TitleReportExtentUnit =
  | 'sqft' | 'sqm' | 'acres' | 'cents' | 'guntas' | 'hectares';

export type TitleReportDocumentType =
  | 'sale_deed' | 'gift_deed' | 'partition_deed' | 'will'
  | 'patta' | 'chitta' | 'adangal' | 'khata' | 'rtc' | 'seven_twelve'
  | 'ec' | 'mutation' | 'dc_conversion'
  | 'building_plan' | 'oc' | 'cc' | 'noc' | 'rera'
  | 'property_tax_receipt' | 'death_certificate' | 'legal_heir_certificate'
  | 'family_tree_affidavit' | 'other';

export type TitleReportCopyType =
  | 'original' | 'certified' | 'photocopy' | 'notarised_copy';

export type TitleReportExtractionStatus =
  | 'none' | 'pending' | 'done' | 'failed';

export type TitleReportEcForm = 'form_15' | 'form_16';

export type TitleReportEncumbranceStatus = 'subsisting' | 'discharged';

export type TitleReportSearchType =
  | 'sro' | 'revenue' | 'municipal'
  | 'litigation_hc' | 'litigation_dc' | 'litigation_drt' | 'litigation_nclt'
  | 'gst' | 'ibbi' | 'mca' | 'attachment' | 'other';

export type TitleReportLitigationRelevance = 'direct' | 'indirect' | 'none';

export type TitleReportApprovalType =
  | 'rera' | 'building_plan' | 'layout' | 'oc' | 'cc'
  | 'fire_noc' | 'pollution_noc' | 'aai_noc' | 'environment'
  | 'dc_conversion' | 'khata_transfer' | 'other';

export type TitleReportApprovalStatus =
  | 'valid' | 'expired' | 'not_obtained' | 'not_applicable';

export type TitleReportPersonalLaw =
  | 'hindu' | 'muslim' | 'christian' | 'parsi' | 'special_marriage' | 'other';

export type TitleReportConsentStatus =
  | 'obtained' | 'pending' | 'not_required';

export type TitleReportDefectCategory =
  | 'chain_gap' | 'unregistered_link' | 'stamp_duty' | 'extent_mismatch'
  | 'subsisting_encumbrance' | 'pending_litigation' | 'missing_noc'
  | 'approval_lapsed' | 'inheritance_gap' | 'other';

export type TitleReportDefectSeverity = 'info' | 'warning' | 'blocker';

export type TitleReportDefectSource = 'ai' | 'advocate' | 'imported';

export type TitleReportAiRunType = 'defects_analysis' | 'opinion_synthesis';

export type TitleReportAiRunStatus = 'pending' | 'running' | 'done' | 'failed';

export type TitleReportExportFormat = 'pdf' | 'docx';

/** Two-letter India state code carried on the header, or 'OTHER'. The
 *  wizard's JurisdictionFields uses this to surface the right revenue-record
 *  vocabulary (TN: Patta/Chitta; KA: Khata/RTC; MH: 7/12; TG/AP: Dharani/1-B). */
export type TitleReportJurisdiction =
  | 'TN' | 'KA' | 'MH' | 'TG' | 'AP' | 'DL' | 'UP' | 'GJ' | 'RJ' | 'WB' | 'KL'
  | 'PB' | 'HR' | 'MP' | 'CG' | 'OR' | 'JH' | 'BR' | 'AS' | 'OTHER';

/** Typed ref the AI defects pass emits to point at the row that triggered
 *  the defect. Stored as part of TitleReportDefect.refs (jsonb in the DB). */
export interface TitleReportDefectRef {
  kind:
    | 'chain_link' | 'document' | 'encumbrance'
    | 'litigation' | 'approval' | 'heir';
  id: ID;
}

export interface TitleReportProperty {
  id: ID;
  titleReportId: ID;
  address: string;
  surveyNo: string | null;
  subDivision: string | null;
  extentValue: number | null;
  extentUnit: TitleReportExtentUnit | null;
  boundaryNorth: string | null;
  boundarySouth: string | null;
  boundaryEast: string | null;
  boundaryWest: string | null;
  scheduleA: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Jurisdiction-specific revenue/municipal record references. Keys vary by
   *  state (patta_no, chitta_no, khata_no, rtc_no, seven_twelve, etc.).
   *  The wizard's JurisdictionFields component drives which keys are surfaced. */
  jurisdictionSpecific: Record<string, string | number | null>;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportChainLink {
  id: ID;
  titleReportId: ID;
  sequenceNo: number;
  linkType: TitleReportChainLinkType;
  transferor: string;
  transferee: string;
  documentDate: string | null;
  documentNo: string | null;
  sroOffice: string | null;
  bookNo: string | null;
  volumeNo: string | null;
  pages: string | null;
  stampDutyPaid: number | null;
  consideration: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportDocument {
  id: ID;
  titleReportId: ID;
  documentType: TitleReportDocumentType;
  documentLabel: string;
  parties: string | null;
  documentDate: string | null;
  registrationNo: string | null;
  sroOffice: string | null;
  copyType: TitleReportCopyType | null;
  storageRef: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number | null;
  /** Heuristic-or-AI extracted values surfaced as accept/reject suggestions
   *  in DocumentDropzone. Never overwrites user-entered fields. */
  extractedPayload: Record<string, unknown>;
  extractionStatus: TitleReportExtractionStatus;
  extractionError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportEncumbrance {
  id: ID;
  titleReportId: ID;
  ecPeriodFrom: string | null;
  ecPeriodTo: string | null;
  ecOffice: string | null;
  ecForm: TitleReportEcForm | null;
  transactionNo: string | null;
  transactionDate: string | null;
  transactionType: string | null;
  parties: string | null;
  consideration: number | null;
  status: TitleReportEncumbranceStatus;
  dischargeDocRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportSearch {
  id: ID;
  titleReportId: ID;
  searchType: TitleReportSearchType;
  searchOffice: string | null;
  searchQuery: string | null;
  searchDate: string | null;
  resultSummary: string | null;
  resultNegative: boolean;
  attachmentRef: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportLitigation {
  id: ID;
  titleReportId: ID;
  court: string | null;
  caseNumber: string | null;
  parties: string | null;
  causeOfAction: string | null;
  stage: string | null;
  relevance: TitleReportLitigationRelevance;
  nextDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportStatutoryApproval {
  id: ID;
  titleReportId: ID;
  approvalType: TitleReportApprovalType;
  authority: string | null;
  referenceNo: string | null;
  issueDate: string | null;
  validity: string | null;
  status: TitleReportApprovalStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportHeir {
  id: ID;
  titleReportId: ID;
  predecessorName: string;
  predecessorDod: string | null;
  personalLaw: TitleReportPersonalLaw;
  heirName: string;
  relationship: string | null;
  share: string | null;
  consentStatus: TitleReportConsentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportDefect {
  id: ID;
  titleReportId: ID;
  category: TitleReportDefectCategory;
  severity: TitleReportDefectSeverity;
  description: string;
  recommendation: string | null;
  source: TitleReportDefectSource;
  refs: TitleReportDefectRef[];
  acknowledgedBy: ID | null;
  acknowledgedAt: string | null;
  dismissed: boolean;
  dismissedReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TitleReportAiRun {
  id: ID;
  titleReportId: ID;
  runType: TitleReportAiRunType;
  model: string | null;
  provider: string | null;
  inputHash: string | null;
  /** Typed by runType — TitleReportDefectsAnalysis or TitleReportOpinionSynthesis. */
  output: Record<string, unknown>;
  status: TitleReportAiRunStatus;
  error: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  durationMs: number | null;
  createdBy: ID | null;
  createdAt: string;
  completedAt: string | null;
}

export interface TitleReportExport {
  id: ID;
  titleReportId: ID;
  format: TitleReportExportFormat;
  letterheadId: ID | null;
  storageRef: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number | null;
  createdBy: ID | null;
  createdAt: string;
}

/** Header row — what the list view renders, what PATCH /:id mutates. */
export interface TitleReport {
  id: ID;
  firmId: ID;
  caseId: ID | null;
  clientId: ID | null;
  createdBy: ID;
  assignedTo: ID | null;
  status: TitleReportStatus;
  reportNumber: string;
  jurisdictionState: TitleReportJurisdiction;
  applicantName: string;
  applicantType: TitleReportApplicantType;
  bankName: string | null;
  bankBranch: string | null;
  loanReference: string | null;
  searchPeriodFrom: string | null;
  searchPeriodTo: string | null;
  opinionVerdict: TitleReportOpinionVerdict;
  opinionSummary: string | null;
  finalisedAt: string | null;
  issuedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Fully hydrated tree returned by GET /api/title-reports/:id. The wizard's
 *  React Query hook caches this object and patches sub-arrays on mutations. */
export interface TitleReportFull extends TitleReport {
  property: TitleReportProperty | null;
  chainLinks: TitleReportChainLink[];
  documents: TitleReportDocument[];
  encumbrances: TitleReportEncumbrance[];
  searches: TitleReportSearch[];
  litigation: TitleReportLitigation[];
  approvals: TitleReportStatutoryApproval[];
  heirs: TitleReportHeir[];
  defects: TitleReportDefect[];
  /** Latest run of each type (defects + opinion). Older runs are kept in
   *  the DB for replay but not returned in the hydrated tree. */
  aiRuns: TitleReportAiRun[];
  exports: TitleReportExport[];
}

/** Output schema of the defects_analysis prompt. Validated with Zod on
 *  the API side; the same shape lands in TitleReportAiRun.output. */
export interface TitleReportDefectsAnalysis {
  defects: Array<{
    category: TitleReportDefectCategory;
    severity: TitleReportDefectSeverity;
    description: string;
    recommendation: string;
    refs: TitleReportDefectRef[];
  }>;
  /** Total years missing across the 30-year window. */
  chainGapYears: number;
  /** 0-100. Higher = more complete record. */
  completenessScore: number;
  notes: string;
}

/** Output schema of the opinion_synthesis prompt. */
export interface TitleReportOpinionSynthesis {
  verdict: 'clear' | 'clear_with_conditions' | 'not_clear';
  conditions: string[];
  reasoning: string;
  listOfOriginals: string[];
  certifications: string[];
}

// ---- DTOs ------------------------------------------------------------------

export interface CreateTitleReportDto {
  jurisdictionState: TitleReportJurisdiction;
  applicantName: string;
  applicantType?: TitleReportApplicantType;
  bankName?: string;
  bankBranch?: string;
  loanReference?: string;
  caseId?: ID;
  clientId?: ID;
  assignedTo?: ID;
  searchPeriodFrom?: string;
  searchPeriodTo?: string;
}

export interface UpdateTitleReportDto {
  jurisdictionState?: TitleReportJurisdiction;
  applicantName?: string;
  applicantType?: TitleReportApplicantType;
  bankName?: string | null;
  bankBranch?: string | null;
  loanReference?: string | null;
  caseId?: ID | null;
  clientId?: ID | null;
  assignedTo?: ID | null;
  searchPeriodFrom?: string | null;
  searchPeriodTo?: string | null;
  opinionVerdict?: TitleReportOpinionVerdict;
  opinionSummary?: string | null;
}

export interface UpsertTitleReportPropertyDto {
  address: string;
  surveyNo?: string;
  subDivision?: string;
  extentValue?: number;
  extentUnit?: TitleReportExtentUnit;
  boundaryNorth?: string;
  boundarySouth?: string;
  boundaryEast?: string;
  boundaryWest?: string;
  scheduleA?: string;
  latitude?: number;
  longitude?: number;
  jurisdictionSpecific?: Record<string, string | number | null>;
}

export interface ChainLinkDto {
  sequenceNo: number;
  linkType: TitleReportChainLinkType;
  transferor: string;
  transferee: string;
  documentDate?: string;
  documentNo?: string;
  sroOffice?: string;
  bookNo?: string;
  volumeNo?: string;
  pages?: string;
  stampDutyPaid?: number;
  consideration?: number;
  notes?: string;
}

export interface EncumbranceDto {
  ecPeriodFrom?: string;
  ecPeriodTo?: string;
  ecOffice?: string;
  ecForm?: TitleReportEcForm;
  transactionNo?: string;
  transactionDate?: string;
  transactionType?: string;
  parties?: string;
  consideration?: number;
  status?: TitleReportEncumbranceStatus;
  dischargeDocRef?: string;
}

export interface SearchEntryDto {
  searchType: TitleReportSearchType;
  searchOffice?: string;
  searchQuery?: string;
  searchDate?: string;
  resultSummary?: string;
  resultNegative?: boolean;
  attachmentRef?: string;
}

export interface LitigationEntryDto {
  court?: string;
  caseNumber?: string;
  parties?: string;
  causeOfAction?: string;
  stage?: string;
  relevance?: TitleReportLitigationRelevance;
  nextDate?: string;
  notes?: string;
}

export interface StatutoryApprovalDto {
  approvalType: TitleReportApprovalType;
  authority?: string;
  referenceNo?: string;
  issueDate?: string;
  validity?: string;
  status?: TitleReportApprovalStatus;
}

export interface HeirDto {
  predecessorName: string;
  predecessorDod?: string;
  personalLaw?: TitleReportPersonalLaw;
  heirName: string;
  relationship?: string;
  share?: string;
  consentStatus?: TitleReportConsentStatus;
}

export interface ManualDefectDto {
  category: TitleReportDefectCategory;
  severity: TitleReportDefectSeverity;
  description: string;
  recommendation?: string;
  refs?: TitleReportDefectRef[];
}

export interface DefectAckDto {
  /** 'ack' = accept the defect (will appear in the report); 'dismiss' = hide
   *  it (must include reason); 'edit' = patch description / recommendation /
   *  severity in place (used by advocates refining an AI-flagged defect). */
  action: 'ack' | 'dismiss' | 'edit';
  reason?: string;
  description?: string;
  recommendation?: string | null;
  severity?: TitleReportDefectSeverity;
}

export interface RunAiAnalysisDto {
  /** Force re-run even if there's already a recent run with the same inputs. */
  force?: boolean;
}

export interface ExtractDocumentDto {
  /** When set, only re-run extraction for this single document. */
  documentId?: ID;
}

export interface TitleReportTransitionDto {
  to: TitleReportStatus;
  /** Required when transitioning to 'withdrawn'; surfaced in the audit row. */
  reason?: string;
}

export interface TitleReportExportRequestDto {
  format?: TitleReportExportFormat;
  letterheadId?: ID;
}

export interface TitleReportExportResponse {
  exportId: ID;
  /** Signed download URL for the generated blob. Expires in 5 minutes. */
  downloadUrl: string;
  fileName: string;
}

/** List-view filters. All optional; the route applies AND semantics. */
export interface TitleReportListQuery {
  status?: TitleReportStatus;
  jurisdictionState?: TitleReportJurisdiction;
  assignedTo?: ID;
  bank?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface TitleReportListResponse {
  items: TitleReport[];
  total: number;
  page: number;
  pageSize: number;
}

/** Per-cycle quota status (Solo: 2 reports / billing cycle). Shape mirrors
 *  the ai-quota service's QuotaStatus so the frontend can render the same
 *  "X of Y used this month" chip. */
export interface TitleReportQuotaStatus {
  cap: number;
  used: number;
  remaining: number;
  cycleStart: string;
  cycleEnd: string;
  planTier: UserPlan | null;
}

// ---- AI credits (migration 0108, features/ai-credits.md) --------------------

/** GET /credits: the firm's shared pool. 1 credit = one 400-word page. */
export interface CreditBalance {
  /** Credits left now (plan + Brief Packs + admin grants). */
  balance: number;
  /** This month's plan allowance. */
  allowance: number;
  /** Used from this month's allowance. */
  usedThisCycle: number;
  /** Brief Pack / admin credits left (they outlast the month). */
  topup: number;
  /** When the plan allowance resets. */
  resetsAt: string | null;
  /** Demo mode (no database): nothing is metered. */
  unlimited: boolean;
}

/** Drafted pages past the balance, held on the server until unlocked. */
export interface DraftLock {
  draftKey: string;
  /** Credits needed to unlock the rest. */
  lockedCredits: number;
}

export * from './sales';
export * from './admin-analytics';
export * from './admin-command';
export * from './admin-billing';
export * from './legal-pack';
export * from './sales-team';

export * from './blog-manager';
