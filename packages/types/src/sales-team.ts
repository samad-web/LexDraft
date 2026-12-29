// =============================================================================
// Sales team: own login + dashboard for DifAi's sales staff
// (build-docs/features/sales-team.md, owner 2026-12-29, migration 0170).
//
// Roles: 'rep' sees only the leads, meetings and tasks assigned to them.
// 'manager' sees the whole team and assigns work. A superadmin may also use
// /sales and counts as a manager there. Staff are users with
// users.sales_role set, no firm and no superadmin rights.
//
// API: /api/sales/* (requireAuth + requireSalesAccess), owner-only staff
// management under /api/admin/sales-team/*, sign-in at /api/auth/sales/*.
// Type-only module (see sales.ts header).
// =============================================================================

import type {
  SalesActivity, SalesCallOutcome, SalesLeadCard, SalesMessage, SalesMessagePreview, SalesSource,
  SalesStage, SalesTask, SalesTemperature,
} from './sales';

export type SalesRole = 'rep' | 'manager';
/** How the caller acts in /sales: a superadmin counts as 'owner' (manager rights). */
export type SalesViewerRole = SalesRole | 'owner';

// ---- people --------------------------------------------------------------

export interface SalesStaffMember {
  id: string;
  name: string;
  email: string;
  role: SalesRole;
  phone: string | null;
  city: string | null;
  /** e.g. ['ta', 'en'] */
  languages: string[];
  available: boolean;
  /** 'invited' until they set a password; 'paused' = users.status suspended. */
  status: 'invited' | 'active' | 'paused' | 'removed';
  invitedAt: string;
  passwordSetAt: string | null;
  /** Two-step login set up (TOTP). */
  mfaEnrolled: boolean;
  lastSeenAt: string | null;
  /** Open (not won/lost/disqualified) leads assigned to them. */
  openLeads: number;
  /** Assigned but not accepted yet. */
  pendingAccept: number;
  /** Meetings today (IST) still SCHEDULED. */
  meetingsToday: number;
  /** Only on POST /staff and POST /staff/:id/invite: whether the invite email went.
   *  link is set only when it did not (no SMTP), so the owner can share it another way. */
  invite?: { emailed: boolean; link: string | null };
}

/** Anyone a lead or meeting can be given to: staff (not removed) + superadmins. */
export interface SalesAssignee {
  id: string;
  name: string;
  role: SalesViewerRole;
  available: boolean;
}

export interface SalesMe {
  id: string;
  name: string;
  email: string;
  role: SalesViewerRole;
  available: boolean;
  team: SalesAssignee[];
  settings: SalesTeamSettings;
  /** Labels, so the web needs no copies: stages, sources, call outcomes, meeting modes, objections. */
  labels: {
    stages: Array<{ key: SalesStage; label: string }>;
    sources: Array<{ key: SalesSource; label: string }>;
    callOutcomes: Array<{ key: SalesCallOutcome; label: string }>;
    meetingModes: Array<{ key: SalesMeetingMode; label: string }>;
    objections: Array<{ key: string; label: string }>;
    returnReasons: Array<{ key: string; label: string }>;
  };
}

export interface SalesTeamSettings {
  /** New unassigned leads (sign-ups, demo bookings, WhatsApp) go to the next available rep. */
  roundRobin: boolean;
  /** Working minutes to accept an assigned lead before it goes back to the manager. */
  acceptMinutes: number;
  /** Phase 2: round-robin and demo picks prefer a rep in the lead's city and language. */
  matchCityLanguage: boolean;
  /** Phase 2: the 8:30 IST morning email (Mon-Sat) to staff who have it on. */
  morningEmail: boolean;
}

// ---- leads for sales staff ----------------------------------------------

/** Phone numbers are masked in lists (+91 98•••••210); reveal-phone gives the full number, logged. */
export interface SalesTeamLeadCard extends SalesLeadCard {
  phoneMasked: string;
  assignedToName: string | null;
  assignedAt: string | null;
  acceptedAt: string | null;
  /** Set while waiting for the assignee to accept. */
  acceptDueAt: string | null;
  lastInboundAt: string | null;
  /** The next SCHEDULED meeting, if any. */
  nextMeeting: Pick<SalesMeeting, 'id' | 'mode' | 'startsAt'> | null;
  /** A meeting has ended without its after-meeting form. */
  outcomeMissing: boolean;
}

export interface SalesTeamLeadList {
  leads: SalesTeamLeadCard[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SalesTeamBoardColumn {
  stage: SalesStage;
  leads: SalesTeamLeadCard[];
  count: number;
}

export interface SalesTeamLeadDetail extends SalesTeamLeadCard {
  email: string | null;
  /** Phase 2: two-letter code ('ta', 'en', 'hi'...). Round-robin matches it; Tamil templates use it. */
  language: string | null;
  messageOptIn: boolean;
  /** True when the lead said yes to WhatsApp tips (marketing templates allowed). */
  tipsConsent: boolean;
  note: string | null;
  lostReason: string | null;
  createdAt: string;
  /** Activities (calls, notes, stage changes, assignments), newest first. */
  activities: SalesActivity[];
  meetings: SalesMeeting[];
  tasks: SalesTask[];
  assignments: SalesAssignmentEntry[];
  /** Counts only, never firm/user/billing links. */
  facts: { drafts: number; cases: number; signedUp: boolean; paid: boolean } | null;
}

export interface SalesAssignmentEntry {
  id: string;
  fromName: string | null;
  toName: string | null;
  byName: string | null;
  reason: 'manual' | 'round_robin' | 'accepted' | 'returned' | 'accept_timeout' | 'staff_removed' | 'demo_booking';
  note: string | null;
  createdAt: string;
}

/** WhatsApp thread with the lead, oldest first (chat order). */
export interface SalesThread {
  messages: SalesMessage[];
  /** Free text is allowed until this time (24 h after their last message); null = closed. */
  windowOpenUntil: string | null;
  sendMode: 'simulated' | 'live';
}

export interface SalesTeamLeadQuery {
  q?: string;
  /** A stage, 'open' (default) or 'all'. */
  stage?: SalesStage | 'open' | 'all';
  /** Managers only: a user id, 'me' or 'none'. Reps always get their own. */
  assigned?: string;
  temperature?: SalesTemperature;
  page?: number;
  pageSize?: number;
}

export interface SalesNewLeadInput {
  name: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  source: 'MANUAL' | 'REFERRAL' | 'OTHER';
  /** 'event' and 'walk_in' are stored in the note/activity for Phase 1. */
  origin?: 'event' | 'walk_in' | 'referral' | 'other';
  note?: string | null;
  /** Managers only; a rep's new lead is theirs, already accepted. */
  assignedToId?: string | null;
  /** Phase 2: two lowercase letters ('ta', 'en'...), or null. */
  language?: string | null;
}

// ---- meetings ------------------------------------------------------------

export type SalesMeetingMode = 'VISIT' | 'VIDEO' | 'PHONE' | 'WHATSAPP' | 'EVENT';
export type SalesMeetingStatus = 'SCHEDULED' | 'HELD' | 'NO_SHOW' | 'RESCHEDULED' | 'CANCELLED';

export interface SalesMeeting {
  id: string;
  leadId: string;
  leadName: string;
  leadCity: string | null;
  assignedToId: string | null;
  assignedToName: string | null;
  demoRequestId: string | null;
  mode: SalesMeetingMode;
  startsAt: string;
  durationMin: number;
  address: string | null;
  mapUrl: string | null;
  joinUrl: string | null;
  status: SalesMeetingStatus;
  outcome: SalesMeetingOutcome | null;
  outcomeAt: string | null;
  /** Ended (startsAt + duration in the past) or checked out of, still SCHEDULED, without a form. */
  outcomeMissing: boolean;
  note: string | null;
  createdAt: string;
  /** The lead's language ('ta', 'en'...): which copy of a button template they get. */
  leadLanguage: string | null;
  // Phase 2: visits (POST /meetings/:id/on-my-way, /check-in, /check-out).
  /** The rep pressed "On my way". */
  onWayAt: string | null;
  checkIn: SalesVisitCheckIn | null;
  checkOutAt: string | null;
  /** The meeting place, read from the map link when it has coordinates. */
  site: { lat: number; lng: number } | null;
}

/** Taken once, when the rep presses Check in. Location is never tracked otherwise. */
export interface SalesVisitCheckIn {
  at: string;
  /** Null for a rep looking at someone else's visit (after a hand-over). */
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  /** Metres from the meeting place; null when the place has no coordinates. */
  distanceM: number | null;
}

/** The WhatsApp templates the meeting buttons send (the Tamil copy is `<key>_ta`). */
export type SalesVisitTemplateKey = 'visit_confirmed' | 'meeting_reminder' | 'visit_on_my_way' | 'rep_changed';

/**
 * What happened to a WhatsApp message a button asked for. sent = it left for
 * WhatsApp. Otherwise reason: 'simulated' (test mode: stored, not sent),
 * 'opted_out', 'template_not_approved', 'template_missing', or the error text.
 */
export interface SalesVisitMessageResult {
  sent: boolean;
  reason: string | null;
  /** The template used ('visit_on_my_way' or 'visit_on_my_way_ta'...). */
  templateKey: string | null;
}

/** POST /meetings/:id/on-my-way, /check-in, /check-out, /send. */
export interface SalesVisitActionResult {
  meeting: SalesMeeting;
  /** Null when no message was asked for. */
  message: SalesVisitMessageResult | null;
}

/** GET /visits/messages: whether each button's template can be sent now. */
export interface SalesVisitMessages {
  sendMode: 'simulated' | 'live';
  /**
   * Per copy, by the sender's own rule (approved by WhatsApp, switched on; live
   * also needs the Wasi name). A Tamil lead gets the Tamil copy when it can go,
   * else the English one; every other lead the English one. false for the copy
   * a lead would get = "Waiting for WhatsApp approval".
   */
  ready: Record<SalesVisitTemplateKey, { en: boolean; ta: boolean }>;
}

export interface SalesMeetingInput {
  leadId: string;
  mode: SalesMeetingMode;
  startsAt: string;
  durationMin?: number;
  address?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  note?: string | null;
  /** Managers only; default = the lead's assignee, else the caller. */
  assignedToId?: string | null;
  /** Phase 2: book even though the person is off or outside their hours then (409 code 'rep_away' otherwise). */
  allowAway?: boolean;
}

export interface SalesMeetingPatch {
  startsAt?: string;
  durationMin?: number;
  mode?: SalesMeetingMode;
  address?: string | null;
  mapUrl?: string | null;
  joinUrl?: string | null;
  note?: string | null;
  /** CANCELLED only here; HELD / NO_SHOW / RESCHEDULED come with the outcome form. */
  status?: 'CANCELLED';
  /** Managers only. */
  assignedToId?: string | null;
  /** Phase 2: see SalesMeetingInput.allowAway. */
  allowAway?: boolean;
}

/** The after-meeting form. The required fields must be present. */
export interface SalesMeetingOutcome {
  // Required
  held: 'held' | 'no_show' | 'rescheduled' | 'cancelled';
  mode: SalesMeetingMode;
  interest: SalesTemperature;
  nextStep: string;
  /** ISO; required unless the deal is closed with this form (stage WON / LOST / DISQUALIFIED). */
  nextStepAt: string | null;
  officeSize: { advocates: number; juniors: number; clerks: number };
  /** A key from labels.objections, or 'none'. */
  objection: string;
  consentAsked: boolean;
  /** Recorded as WhatsApp tips consent when true. */
  consentGiven: boolean;
  // Optional
  decisionMakerPresent?: boolean;
  courts?: Array<'district' | 'high_court' | 'supreme_court' | 'tribunal'>;
  practiceArea?: string;
  draftingLanguage?: string;
  firstDocument?: string;
  currentTool?: 'manual' | 'word' | 'other_software' | 'none';
  accountCreated?: boolean;
  paid?: boolean;
  trialRequested?: boolean;
  travelKm?: number;
  notes?: string;
}

export interface SalesOutcomeInput {
  outcome: SalesMeetingOutcome;
  /** Optional stage change made with the form (e.g. DEMO_DONE, LOST). */
  stage?: SalesStage;
  lostReason?: string | null;
  /** When held = 'rescheduled': the new time creates a new SCHEDULED meeting. */
  rescheduleTo?: string | null;
}

// ---- today / missed ------------------------------------------------------

export interface SalesTodayItem {
  kind: 'meeting' | 'task' | 'follow_up' | 'reply' | 'accept';
  /** Sort key: meeting start, task due, follow-up time, reply time, accept deadline. */
  at: string;
  leadId: string | null;
  leadName: string | null;
  phoneMasked: string | null;
  title: string;
  meeting?: SalesMeeting;
  task?: SalesTask;
  overdue: boolean;
}

export interface SalesToday {
  items: SalesTodayItem[];
  counts: { meetings: number; tasks: number; followUps: number; replies: number; accept: number; overdue: number };
}

/** Manager view: what slipped. */
export interface SalesMissed {
  notAccepted: SalesTeamLeadCard[];
  /** Meetings ended more than 2 h ago without the form. */
  noOutcome: SalesMeeting[];
  overdueTasks: SalesTask[];
  /** The lead wrote more than 2 h ago and nobody replied or called since. */
  unanswered: SalesTeamLeadCard[];
  unassigned: SalesTeamLeadCard[];
  /** Phase 2: visits in the last 7 days that ended without a check-in. */
  noCheckIn: SalesMeeting[];
}

// ---- alerts (pop-ups) ----------------------------------------------------

export type SalesAlertKind =
  | 'assigned'        // ack required: Accept
  | 'accept_timeout'  // to managers: not accepted in time, back in Unassigned
  | 'returned'        // to managers: a rep gave a lead back
  | 'meeting_soon'
  | 'lead_replied'
  | 'task_overdue'
  | 'time_off'        // Phase 2, to managers: someone added time off with meetings booked in it
  | 'info';

export interface SalesAlert {
  id: string;
  kind: SalesAlertKind;
  title: string;
  body: string | null;
  leadId: string | null;
  meetingId: string | null;
  ackRequired: boolean;
  ackedAt: string | null;
  read: boolean;
  createdAt: string;
}

/** Live events on GET /api/sales/stream (SSE; fetch with the bearer header, as team chat does). */
export type SalesStreamEvent =
  | { type: 'alert'; alert: SalesAlert }
  | { type: 'lead.updated'; leadId: string }
  | { type: 'message.created'; leadId: string; messageId: string }
  | { type: 'meeting.updated'; meetingId: string; leadId: string }
  // Phase 2
  | { type: 'chat.message'; threadId: string; messageId: string }
  | { type: 'chat.read'; threadId: string }
  | { type: 'availability.updated'; userId: string };

// ---- owner: staff management (/api/admin/sales-team) -------------------

export interface SalesStaffInput {
  name: string;
  email: string;
  role: SalesRole;
  phone?: string | null;
  city?: string | null;
  languages?: string[];
}

export interface SalesStaffPatch {
  name?: string;
  role?: SalesRole;
  phone?: string | null;
  city?: string | null;
  languages?: string[];
  available?: boolean;
}

/** Result of removing a person: where their open work went. */
export interface SalesStaffRemoval {
  leadsMoved: number;
  tasksMoved: number;
  meetingsMoved: number;
  /** The manager it went to, or null (Unassigned). */
  movedToId: string | null;
  /** Only on GET /staff/:id/removal (the preview for the confirm dialog). */
  movedToName?: string | null;
}

// ---- sign-in -------------------------------------------------------------

/** POST /api/auth/sales/set-password: from the invite (or reset) link. */
export interface SalesSetPasswordInput {
  token: string;
  password: string;
}

// =============================================================================
// Phase 2 (migration 0172): chat, availability and calendar, numbers,
// morning email. Visit types are with the meetings above.
// =============================================================================

// ---- chat (/api/sales/chat) ----------------------------------------------
// One 'team' room (everyone on the team, superadmins included) and direct
// chats between two people. Who may chat: anyone in SalesMe.team.

export interface SalesChatThread {
  id: string;
  kind: 'team' | 'direct';
  /** 'Team', or the other person's name. */
  title: string;
  /** Direct chats: the other person. */
  other: SalesAssignee | null;
  /** mine: the viewer wrote it (the list shows "You:", the toast skips it). */
  lastMessage: { body: string; authorName: string | null; createdAt: string; mine: boolean } | null;
  unread: number;
}

export interface SalesChatMessage {
  id: string;
  threadId: string;
  authorId: string | null;
  authorName: string | null;
  mine: boolean;
  body: string;
  /** "About this deal". Null when there is none, or when this viewer cannot see that lead (a rep sees only their own). */
  lead: { id: string; name: string } | null;
  createdAt: string;
}

export interface SalesChatPage {
  /** Oldest first. */
  messages: SalesChatMessage[];
  /** Pass as ?before= for older messages; null = no more. */
  nextBefore: string | null;
}

export interface SalesChatSendInput {
  body: string;
  /** The author must be able to see the lead. */
  leadId?: string | null;
}

// ---- availability and calendar (/api/sales/availability, /calendar) ------

/** Weekly hours, IST. days: 0 = Sunday ... 6 = Saturday. from/to 'HH:MM', 24 h, from < to. */
export interface SalesWorkHours {
  days: number[];
  from: string;
  to: string;
}

export interface SalesTimeOff {
  id: string;
  userId: string;
  userName: string;
  /** YYYY-MM-DD (IST), both days included. */
  startsOn: string;
  endsOn: string;
  note: string | null;
  createdAt: string;
}

export interface SalesAvailability {
  userId: string;
  name: string;
  role: SalesViewerRole;
  /** Their own, or the company's (Mon-Sat 10:00-19:00) when they have none. */
  workHours: SalesWorkHours;
  usesCompanyHours: boolean;
  /** Current and coming time off, soonest first. */
  timeOff: SalesTimeOff[];
  offToday: boolean;
  /** Inside their hours now, not off, and their "available" switch is on. */
  workingNow: boolean;
}

export interface SalesTimeOffInput {
  startsOn: string;
  endsOn: string;
  note?: string | null;
}

export interface SalesCalendar {
  from: string;
  to: string;
  /** Reps: their own. Managers: the whole team (or ?assigned=). */
  meetings: SalesMeeting[];
  timeOff: SalesTimeOff[];
  /** Everyone shown, in a fixed order; colour = index (the web keeps a palette). */
  people: Array<{ id: string; name: string; role: SalesViewerRole }>;
}

// ---- numbers (/api/sales/numbers) ----------------------------------------

export interface SalesNumbersRow {
  /** Leads given to them in the period (manual, round-robin, demo booking). */
  assigned: number;
  accepted: number;
  /** Given back or timed out. */
  returned: number;
  /** Median minutes from being given a lead to accepting it. */
  medianAcceptMin: number | null;
  /** Median minutes from being given a lead to the first call, message or note on it. */
  medianFirstResponseMin: number | null;
  meetingsBooked: number;
  meetingsHeld: number;
  noShows: number;
  /** Ended meetings still without the after-meeting form. */
  formsMissing: number;
  won: number;
  lost: number;
  /** won / assigned, 0-1; null when nothing was assigned. */
  conversion: number | null;
  /** Sum of deal_value of the leads won. */
  wonValue: number;
}

export interface SalesNumbersPerson extends SalesNumbersRow {
  userId: string;
  name: string;
  role: SalesViewerRole;
}

export interface SalesNumbers {
  /** YYYY-MM-DD, IST, both included. */
  from: string;
  to: string;
  /** Reps: only themselves. Managers: everyone with work in the period. */
  people: SalesNumbersPerson[];
  /** Sum over people (for a rep, the same as their row). */
  total: SalesNumbersRow;
  /** Leads created in the period, by where they came from. */
  bySource: Array<{ source: SalesSource; label: string; leads: number; won: number; conversion: number | null }>;
  /** Meetings in the period, by type. */
  byMode: Array<{ mode: SalesMeetingMode; label: string; booked: number; held: number; won: number }>;
}

/** GET/PATCH /api/sales/me/preferences. */
export interface SalesPreferences {
  /** The person's own switch. Sales staff only; superadmins have no staff row (always false for them). */
  morningEmail: boolean;
  /** The owner's team-wide switch (SalesTeamSettings.morningEmail). When false nobody gets it,
   *  whatever morningEmail says; the web shows the switch disabled with a note. */
  teamMorningEmail: boolean;
}

export type { SalesMessagePreview };
