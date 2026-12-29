// =============================================================================
// Sales pipeline, automations and WhatsApp flows (build-docs/features/sales-pipeline.md).
// Superadmin only: DifAi's own leads (sign-ups, demo bookings, WhatsApp
// enquiries), not an advocate's client leads (that is `Lead` in index.ts).
//
// Type-only module: apps/api runs compiled JS under plain Node, which cannot
// load this .ts file at runtime. Labels and option lists come from
// GET /admin/sales/meta, so the API stays the one place they are defined.
// =============================================================================

export type SalesStage =
  | 'NEW' | 'CONTACTED' | 'QUALIFIED' | 'DEMO_BOOKED' | 'DEMO_DONE' | 'PLAN_CHOSEN'
  | 'WON' | 'LOST' | 'DISQUALIFIED';
export type SalesStageKind = 'open' | 'won' | 'lost' | 'hidden';
export type SalesTemperature = 'HOT' | 'WARM' | 'COLD';
export type SalesSource = 'SIGNUP' | 'DEMO' | 'WHATSAPP' | 'WEBSITE' | 'REFERRAL' | 'MANUAL' | 'OTHER';
export type SalesAccountType = 'advocate' | 'chambers' | 'firm' | 'student';

export type SalesTrigger =
  | 'LEAD_CREATED' | 'STAGE_CHANGED' | 'TEMPERATURE_CHANGED' | 'MESSAGE_RECEIVED' | 'APPOINTMENT_BOOKED'
  | 'APPOINTMENT_REMINDER' | 'NO_RESPONSE';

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
  | { type: 'SET_FOLLOW_UP'; inHours: number };

/** Flows can also change the lead (through moveStage, with a depth limit). */
export type FlowAction =
  | SalesAction
  | { type: 'SET_TEMPERATURE'; temperature: SalesTemperature }
  | { type: 'SET_STAGE'; stage: SalesStage };

export interface SalesMeta {
  stages: Array<{ key: SalesStage; label: string; kind: SalesStageKind }>;
  boardStages: SalesStage[];
  triggers: Array<{ key: SalesTrigger; label: string; kind: 'event' | 'schedule' }>;
  conditionFields: Array<{ key: string; label: string; options: string[] | null }>;
  actionLabels: Record<FlowAction['type'], string>;
  temperatures: SalesTemperature[];
  sources: SalesSource[];
  accountTypes: SalesAccountType[];
  /** {{variables}} a message template may use. */
  templateVariables: Array<{ key: string; label: string }>;
  /** Superadmins: who a lead can be assigned to and who gets manager alerts. */
  team: Array<{ id: string; name: string; email: string }>;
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
  lastContactAt: string | null;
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

export interface SalesTask {
  id: string;
  leadId: string | null;
  leadName: string | null;
  /** Free-account follow-ups (complimentary-accounts.md) belong to a firm, with or without a lead. */
  firmId?: string | null;
  assignedToId: string | null;
  title: string;
  dueAt: string;
  priority: TaskPriority;
  done: boolean;
  createdAt: string;
}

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

export interface SalesLeadDetail {
  lead: SalesLead;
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
  /** Whether Wasi's message webhook secret is set on the server (replies, STOP). */
  webhookReady: boolean;
}

// ---- WhatsApp flows ------------------------------------------------------

export type FlowNodeType = 'start' | 'message' | 'wait' | 'wait_reply' | 'condition' | 'action' | 'end';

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
  | FlowStartData | FlowMessageData | FlowWaitData | FlowWaitReplyData | FlowConditionData | FlowActionData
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
