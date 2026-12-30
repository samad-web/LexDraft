// =============================================================================
// Sales pipeline, automations and WhatsApp flows (build-docs/features/sales-pipeline.md).
// Superadmin only: DifAi's own leads (sign-ups, demo bookings, WhatsApp
// enquiries), not an advocate's client leads (that is `Lead` in index.ts).
//
// Type-only module: apps/api runs compiled JS under plain Node, which cannot
// load this .ts file at runtime. Labels and option lists come from
// GET /admin/sales/meta, so the API stays the one place they are defined.
// =============================================================================

import type { TrafficChannel } from './admin-analytics';

export type SalesStage =
  | 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'DEMO_BOOKED' | 'DEMO_DONE' | 'PLAN_CHOSEN'
  | 'WON' | 'LOST' | 'DISQUALIFIED';
export type SalesStageKind = 'open' | 'won' | 'lost' | 'hidden';
export type SalesTemperature = 'HOT' | 'WARM' | 'COLD';
export type SalesSource = 'SIGNUP' | 'DEMO' | 'WHATSAPP' | 'WEBSITE' | 'REFERRAL' | 'MANUAL' | 'OTHER';
export type SalesAccountType = 'advocate' | 'chambers' | 'firm' | 'student';

export type SalesTrigger =
  | 'LEAD_CREATED' | 'STAGE_CHANGED' | 'TEMPERATURE_CHANGED' | 'MESSAGE_RECEIVED' | 'APPOINTMENT_BOOKED'
  | 'APPOINTMENT_REMINDER' | 'NO_RESPONSE'
  // Nurture v2 (whatsapp-nurture-v2.md): an account owner signed up (after the
  // 30-minute settle, so onboarding has set the account type), opened checkout
  // without paying, or missed a booked demo call.
  | 'SIGNED_UP' | 'CHECKOUT_STARTED' | 'DEMO_MISSED';

export type ConditionOp = 'eq' | 'neq' | 'gte' | 'lte' | 'in';
export interface SalesCondition {
  field: string;
  op: ConditionOp;
  value: string | number | string[];
}

export type TaskPriority = 'LOW' | 'NORMAL' | 'HIGH';

export type SalesAction =
  | { type: 'SEND_MESSAGE'; templateKey: string }
  | { type: 'CREATE_TASK'; title: string; dueInHours: number; priority?: TaskPriority }
  | { type: 'NOTIFY_ASSIGNEE'; title: string }
  | { type: 'NOTIFY_MANAGERS'; title: string }
  | { type: 'SET_FOLLOW_UP'; inHours: number }
  /** Nurture v2: record (or withdraw) the lead's WhatsApp tips consent, e.g. on a "Yes, send tips" tap. */
  | { type: 'SET_WHATSAPP_CONSENT'; granted: boolean; source: string };

/** Flows can also change the lead (through moveStage, with a depth limit). */
export type FlowAction =
  | SalesAction
  | { type: 'SET_TEMPERATURE'; temperature: SalesTemperature }
  | { type: 'SET_STAGE'; stage: SalesStage };

export interface SalesMeta {
  stages: Array<{ key: SalesStage; label: string; kind: SalesStageKind }>;
  boardStages: SalesStage[];
  triggers: Array<{ key: SalesTrigger; label: string; kind: 'event' | 'schedule' }>;
  conditionFields: Array<{ key: string; label: string; options: string[] | null; optionLabels?: Record<string, string> }>;
  actionLabels: Record<FlowAction['type'], string>;
  temperatures: SalesTemperature[];
  sources: SalesSource[];
  accountTypes: SalesAccountType[];
  /** {{variables}} a message template may use. */
  templateVariables: Array<{ key: string; label: string }>;
  /** Superadmins: who a lead can be assigned to and who gets manager alerts. */
  /** Superadmins and active sales staff (salesRole set: sales-team.md). */
  team: Array<{ id: string; name: string; email: string; salesRole?: 'rep' | 'manager' | null }>;
  /** Where leads come from (traffic channels), for the leads list filter. */
  channels?: Array<{ key: TrafficChannel; label: string }>;
  /** Outcomes for "Log a call". */
  callOutcomes?: Array<{ key: SalesCallOutcome; label: string }>;
}

// ---- leads ---------------------------------------------------------------

export interface SalesLeadCard {
  id: string;
  code: string;
  name: string;
  city: string | null;
  stage: SalesStage;
  temperature: SalesTemperature;
  source: SalesSource;
  accountType: SalesAccountType | null;
  value: number | null;
  assignedToId: string | null;
  nextFollowUpAt: string | null;
  /** Last call or message by a person at DifAi (a message from them does not count). */
  lastContactAt: string | null;
  /** Where they came from: the linked account's first visit (users.came_from), else the lead source. Null = not recorded. */
  channel: TrafficChannel | null;
  /** Linked to an internal / test account (left out of admin numbers). Set on the leads list only. */
  internal?: boolean;
}

export interface SalesBoardColumn {
  stage: SalesStage;
  leads: SalesLeadCard[];
  /** Every lead in the column, not only the cards loaded. */
  count: number;
  value: number;
}

export interface SalesLead extends SalesLeadCard {
  phone: string;
  email: string | null;
  dealValue: number | null;
  lostReason: string | null;
  wonAt: string | null;
  messageOptIn: boolean;
  userId: string | null;
  firmId: string | null;
  demoRequestId: string | null;
  /** Last message from the customer: free text and buttons only within 24 hours of it. */
  lastInboundAt: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SalesActivity {
  id: string;
  type: 'STAGE_CHANGE' | 'AUTOMATION' | 'MESSAGE' | 'CALL' | 'NOTE' | 'FLOW' | 'SYSTEM';
  title: string;
  body: string | null;
  userName: string | null;
  createdAt: string;
}

export type SalesMessageStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'SIMULATED' | 'RECEIVED';

export interface SalesMessage {
  id: string;
  direction: 'OUT' | 'IN';
  body: string;
  templateKey: string | null;
  status: SalesMessageStatus;
  error: string | null;
  automated: boolean;
  createdAt: string;
}

export type SalesTaskKind = 'TASK' | 'MANUAL_MESSAGE';

export interface SalesTask {
  id: string;
  leadId: string | null;
  leadName: string | null;
  /** For "Open in WhatsApp" on manual-message tasks. */
  leadPhone: string | null;
  /** Free-account follow-ups (complimentary-accounts.md) belong to a firm, with or without a lead. */
  firmId?: string | null;
  assignedToId: string | null;
  title: string;
  dueAt: string;
  priority: TaskPriority;
  done: boolean;
  createdAt: string;
  /** MANUAL_MESSAGE: a flow's Manual step. A person sends `message` from their phone, then marks it done. */
  kind: SalesTaskKind;
  message: string | null;
  /** The flow that made it, and whether that flow is waiting for it. */
  flowName: string | null;
  flowWaiting: boolean;
}

// ---- leads list (/admin/sales/leads) -------------------------------------

/** What to do next with a lead; the list is sorted in this order. */
export type SalesNextAction = 'overdue' | 'today' | 'hot' | 'new' | 'later' | 'closed';

export interface SalesLeadRow extends SalesLeadCard {
  phone: string;
  email: string | null;
  messageOptIn: boolean;
  lastInboundAt: string | null;
  createdAt: string;
  next: SalesNextAction;
  /** At Contacted or later, but no person contacted the lead (the stage was set by an automation). */
  stageSetAutomatically?: boolean;
}

export type SalesLeadSort = 'next' | 'newest' | 'oldest' | 'followup' | 'name' | 'value';

export interface SalesLeadListQuery {
  q?: string;
  /** A stage, 'open' (every open stage, the default) or 'all'. */
  stage?: SalesStage | 'open' | 'all';
  source?: SalesSource;
  /** A traffic channel, or 'unknown' for not recorded. */
  channel?: TrafficChannel | 'unknown';
  temperature?: SalesTemperature;
  /** A team member's id, 'me' or 'none'. */
  assigned?: string;
  followUp?: 'overdue' | 'today' | 'due' | 'none';
  optIn?: 'yes' | 'no';
  /** 'none': open leads over 24 hours old that nobody at DifAi has contacted (the Overview bucket rule). */
  contact?: 'none';
  /** 'show': internal / test leads too (hidden, and left out of the total and counts, by default). */
  internal?: 'show';
  sort?: SalesLeadSort;
  page?: number;
  pageSize?: number;
}

export interface SalesLeadList {
  leads: SalesLeadRow[];
  /** Leads matching the filters (all pages). */
  total: number;
  page: number;
  pageSize: number;
  /** Over the filtered leads, before the follow-up filter: for the quick chips. */
  counts: { overdue: number; today: number; hot: number; new: number };
  /** Internal / test leads matching the filters that are hidden (0 when "Show internal" is on). */
  hiddenInternal?: number;
}

/** A template or text filled in for one lead, and whether it can be sent now. */
export interface SalesMessagePreview {
  body: string;
  /** {{variables}} with no value: the message can't go out until they are filled. */
  missing: string[];
  windowOpen: boolean;
  /** Null when "Send now" works; else why not, in plain words. */
  blocked: string | null;
  sendMode: 'simulated' | 'live';
}

export type SalesCallOutcome = 'spoke' | 'no_answer' | 'busy' | 'call_back' | 'wrong_number' | 'not_interested';

export interface SalesNotification {
  id: string;
  title: string;
  body: string | null;
  leadId: string | null;
  read: boolean;
  createdAt: string;
}

export type FlowRunStatus = 'ACTIVE' | 'WAITING_REPLY' | 'COMPLETED' | 'STOPPED' | 'FAILED';

export interface FlowRunSummary {
  id: string;
  flowId: string;
  flowName: string;
  leadId: string;
  leadName: string;
  status: FlowRunStatus;
  currentNodeId: string | null;
  nextRunAt: string | null;
  stopReason: string | null;
  startedAt: string;
  endedAt: string | null;
}

/** The first visit of the lead's DifAi account (users.came_from), in words. */
export interface SalesLeadOrigin {
  channel: TrafficChannel | null;
  channelLabel: string;
  /** utm_source, else the referring site. */
  source: string | null;
  campaign: string | null;
  /** First DifAi page they opened. */
  landing: string | null;
  firstSeen: string | null;
}

/** Why a lead is left out of the admin numbers: marked by hand, linked to an internal account,
 *  a company address (difai.in, sirahdigital.in), on the test lists, or booked through an internal demo. */
export type SalesLeadInternalReason = 'marked' | 'account' | 'company_email' | 'test_list' | 'demo';

export interface SalesLeadDetail {
  lead: SalesLead;
  /** Internal / test (left out of every admin number). Optional for older API builds. */
  internal?: { internal: boolean; marked: boolean; reason: SalesLeadInternalReason | null };
  origin: SalesLeadOrigin | null;
  activities: SalesActivity[];
  messages: SalesMessage[];
  tasks: SalesTask[];
  runs: FlowRunSummary[];
}

export interface SalesLeadInput {
  name: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  source?: SalesSource;
  accountType?: SalesAccountType | null;
  temperature?: SalesTemperature;
  value?: number | null;
  assignedToId?: string | null;
  note?: string | null;
}

export type SalesLeadPatch = Partial<Omit<SalesLeadInput, 'phone'>> & {
  nextFollowUpAt?: string | null;
  messageOptIn?: boolean;
};

// ---- automations ---------------------------------------------------------

export interface AutomationRule {
  id: string;
  name: string;
  description: string | null;
  trigger: SalesTrigger;
  conditions: SalesCondition[];
  actions: SalesAction[];
  delayMinutes: number;
  active: boolean;
  runCount: number;
  lastRunAt: string | null;
  lastError: { detail: string | null; createdAt: string } | null;
  createdAt: string;
}

export interface AutomationRuleInput {
  name: string;
  description?: string | null;
  trigger: SalesTrigger;
  conditions?: SalesCondition[];
  actions: SalesAction[];
  delayMinutes?: number;
  active?: boolean;
}

// ---- message templates ---------------------------------------------------

/** MARKETING needs the lead's WhatsApp consent; UTILITY is about their own demo, order or account. */
export type SalesTemplateCategory = 'MARKETING' | 'UTILITY';
export type SalesTemplateButton =
  | { type: 'QUICK_REPLY'; text: string }
  | { type: 'URL'; text: string; url: string }
  | { type: 'PHONE_NUMBER'; text: string; phone: string };
/** Meta review state as Wasi reports it (null = never submitted from DifAi). */
export type WasiApprovalStatus = 'pending' | 'approved' | 'rejected' | 'paused' | 'disabled';

export interface SalesTemplate {
  id: string;
  key: string;
  name: string;
  /** Supports {{variables}}. Sent as free text inside the 24-hour window. */
  body: string;
  /** Meta-approved Wasi template, used outside the 24-hour window. */
  wasiTemplate: string | null;
  active: boolean;
  updatedAt: string;
  // Nurture v2 (migration 0146). Older rows: category null = treated as MARKETING.
  category?: SalesTemplateCategory | null;
  footer?: string | null;
  buttons?: SalesTemplateButton[];
  /** Sample value for each {{variable}}, sent to Meta for review. */
  samples?: Record<string, string>;
  headerType?: 'NONE' | 'VIDEO' | 'DOCUMENT' | 'IMAGE';
  /** platform_settings.sales_media key of the header file (videos, sample PDF). */
  headerMediaKey?: string | null;
  wasiStatus?: WasiApprovalStatus | null;
  /** wasiStatus for the admin screens, with 'not_submitted' when DifAi never sent it to Meta. */
  approvalStatus?: WasiApprovalStatus | 'not_submitted';
  /** Category Meta actually gave it (may differ from `category`). */
  wasiCategory?: string | null;
  wasiReason?: string | null;
  wasiSubmittedAt?: string | null;
  wasiStatusAt?: string | null;
}

export interface SalesTemplateInput {
  key: string;
  name: string;
  body: string;
  wasiTemplate?: string | null;
  active?: boolean;
}

export interface WasiTemplateInfo {
  name: string;
  status: string;
  category: string | null;
  language: string | null;
  body: string | null;
  params: string[];
}

export interface SalesSettings {
  /** simulated: messages are only stored. live: they go out through Wasi. */
  sendMode: 'simulated' | 'live';
  liveSince: string | null;
  liveBy: string | null;
  /** Owner's number for test sends. */
  testPhone: string | null;
  /**
   * Nurture v2 reply router (whatsapp-nurture-v2.md). 'off' (the default):
   * replies are handled as before v2, plus STOP / STOP ALL / START and the
   * button replies. 'tasks': the router also makes tasks for a person.
   * 'replies': tasks plus the automatic answers (price, who is this, the
   * acknowledgement, wrong number).
   */
  replyRouter?: SalesReplyRouter;
  /** Whether Wasi's message webhook secret is set on the server (replies, STOP). */
  webhookReady: boolean;
}

export type SalesReplyRouter = 'off' | 'tasks' | 'replies';

// ---- WhatsApp flows ------------------------------------------------------

export type FlowNodeType = 'start' | 'message' | 'manual' | 'wait' | 'wait_reply' | 'condition' | 'action' | 'end';

export interface FlowStartData {
  /** An event trigger, a keyword the customer sends, or started by hand only. */
  trigger: SalesTrigger | 'KEYWORD' | 'MANUAL';
  keyword?: string;
  conditions: SalesCondition[];
}
export interface FlowMessageData {
  /** A message template, or text written in the step. */
  templateKey?: string | null;
  text?: string | null;
  /** Up to 3 reply buttons, 20 characters each (24-hour window only). */
  buttons: string[];
  /**
   * Nurture v2: when the message may go out (IST). 'instant' = 07:30-23:30, for
   * an answer to the lead's own action; 'evening' = 19:00-20:45 Mon-Sat, the
   * after-court slot for scheduled marketing; 'utility' = 09:00-21:00.
   * Unset = the old rule (anything but 21:00-09:00).
   */
  window?: 'instant' | 'evening' | 'utility';
  /** Nurture v2: what to do when the message can't go (cap reached, template not approved, no consent). Default 'stop'. */
  onSendFail?: 'stop' | 'skip';
}
/**
 * Manual step: a person sends it. The run makes a task for the lead's owner
 * with the message filled in (one tap opens WhatsApp on their phone), then
 * waits. Output 'next' when the task is marked done; 'timeout' when it is not
 * done in time ('next' too when 'timeout' is not connected).
 */
export interface FlowManualData {
  title: string;
  templateKey?: string | null;
  text?: string | null;
  timeoutMinutes: number;
}
export interface FlowWaitData { minutes: number }
export interface FlowWaitReplyData {
  /** One output per option; matched by button text, option number or part of the text. */
  options: string[];
  timeoutMinutes: number;
}
export interface FlowConditionData { conditions: SalesCondition[] }
export interface FlowActionData { actions: FlowAction[] }

export type FlowNodeData =
  | FlowStartData | FlowMessageData | FlowManualData | FlowWaitData | FlowWaitReplyData | FlowConditionData | FlowActionData
  | Record<string, never>;

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  position: { x: number; y: number };
  data: FlowNodeData;
}

/**
 * sourceHandle: 'next' for single-output steps, 'yes' / 'no' for a condition,
 * 'opt:<index>' / 'any' / 'timeout' for wait-for-reply.
 */
export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export interface FlowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface FlowSettings {
  /** A run stops when the lead reaches one of these stages. */
  stopStages: SalesStage[];
  /**
   * Nurture v2: flows sharing a group run one at a time per lead. A flow with a
   * lower `priority` number wins: starting it stops the others' live runs, and
   * a flow can't start while a higher-priority one in its group is live.
   */
  exclusiveGroup?: string;
  priority?: number;
  /** Nurture v2: a reply the run did not ask for pauses it this long (hours) instead of ending it. Default: off (old behaviour). */
  pauseOnReplyHours?: number;
  /** Nurture v2: these triggers stop this flow's live runs for the lead (e.g. APPOINTMENT_BOOKED stops "Not paid"). */
  stopOnTriggers?: SalesTrigger[];
}

export interface WaFlow {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  graph: FlowGraph;
  settings: FlowSettings;
  stats: { active: number; waiting: number; completed: number; stopped: number; failed: number };
  createdAt: string;
  updatedAt: string;
}

export interface WaFlowInput {
  name: string;
  description?: string | null;
  graph?: FlowGraph;
  settings?: Partial<FlowSettings>;
  active?: boolean;
}

export interface FlowStepRecord {
  id: string;
  nodeId: string;
  nodeType: FlowNodeType;
  outcome: string;
  detail: string | null;
  createdAt: string;
}
