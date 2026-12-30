/**
 * Co-Counsel handover DTOs - kept LOCAL to the api package, same convention
 * as coverage.types.ts: lifted into `@lexdraft/types` once the surface
 * stabilises.
 *
 * Denormalisation note: list responses include `requestedByName`/
 * `caseTitle`/`caseCnr` joined at read time (not stored) so the handover
 * board UI doesn't have to fan out a second fetch per row.
 */
import type { AuthResponse } from '@lexdraft/types';

export type HandoverTargetKind = 'in_firm_user' | 'existing_external_user' | 'new_external_invite' | 'open_link';
export type HandoverStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired' | 'revoked';
export type HandoverUrgency = 'normal' | 'urgent';

export interface HandoverRequest {
  id: string;
  caseId: string;
  caseTitle: string;
  caseCnr: string;
  sourceFirmId: string;
  requestedBy: string;
  requestedByName: string | null;
  targetKind: HandoverTargetKind;
  targetUserId: string | null;
  targetName: string | null;
  targetEmail: string | null;
  targetPhone: string | null;
  invitationId: string | null;
  reason: string | null;
  urgency: HandoverUrgency;
  status: HandoverStatus;
  attributedSignup: boolean;
  createdAt: string;
  resolvedAt: string | null;
  /** Only populated on the CREATE response for an `open_link` request - the
   *  raw accept-link token, shown once so the UI can render a copy button +
   *  QR code. Never included in list/get responses (the token is a bearer
   *  credential; re-fetching the list must not leak it again). */
  shareToken?: string;
}

/** Target is a teammate in the caller's own firm (resolved by id), or `open`:
 *  a share link/QR bound to the recipient's WhatsApp number. Only the person
 *  who proves that number by OTP can accept it (co-counsel-lockdown.md). */
export type HandoverTarget =
  | { existingUserId: string }
  | { open: true; phone: string };

export interface CreateHandoverRequestInput {
  target: HandoverTarget;
  reason?: string;
  urgency?: HandoverUrgency;
}

export interface CaseGuestGrant {
  id: string;
  caseId: string;
  guestUserId: string;
  grantingFirmId: string;
  handoverRequestId: string | null;
  status: 'active' | 'revoked';
  createdAt: string;
  revokedAt: string | null;
}

/** Minimal read-only case summary a cross-firm guest is allowed to see.
 *  Deliberately narrower than the full `Case` DTO - no client billing
 *  details, no eCourts identity columns. */
export interface GuestCaseView {
  caseId: string;
  title: string;
  cnr: string;
  court: string;
  stage: string;
  status: string;
  nextHearing: string | null;
  grantedBy: string;
  grantedAt: string;
  /** The sender's note on the handover ("please appear on Monday"). Shown
   *  only after the link is accepted, never on the public link preview. */
  note: string | null;
}

/** Read-only hearing row for a guest's case view. Mirrors the shape of
 *  `Hearing`/`CalendarHearing` but is queried independently of
 *  hearings.service.ts so a guest's access path never shares a query with
 *  the firm-wide listers (which assume `ctx.firmId` owns everything they
 *  return). */
export interface GuestHearingView {
  id: string;
  date: string | null;
  time: string;
  court: string;
  purpose: string;
  status: 'today' | 'upcoming' | 'past';
}

/** Read-only document metadata for a guest's case view. No file bytes are
 *  returned here in Phase 1 - download requires a separate, explicitly
 *  guest-aware signed-URL path (not yet built; see Phase 2). */
export interface GuestDocumentView {
  id: string;
  name: string;
  type: string;
  updated: string;
  hasFile: boolean;
}

/** Read-only case note for a guest. Only `visibility='shared'` notes are
 *  ever included - a guest must never see another firm member's private
 *  working notes, same rule caseNotesService.list applies to firm members. */
export interface GuestNoteView {
  id: string;
  authorName: string;
  title: string | null;
  body: string;
  createdAt: string;
}

export interface GuestCaseDetail {
  summary: GuestCaseView;
  hearings: GuestHearingView[];
  documents: GuestDocumentView[];
  notes: GuestNoteView[];
}

export interface AcceptHandoverByTokenInput {
  name: string;
  /** From /auth/signup/otp/verify: Google identity + verified WhatsApp
   *  number. Its Google email is the new account's email (open-link
   *  invites) and must match the invite's email (email-first invites). */
  signupToken: string;
  /** Strong password for the new account (owner 2026-11-18). */
  password: string;
  /** The ticked Terms + Privacy box, recorded in consent_log like any sign-up.
   *  Missing only from accept pages built before the box (then not recorded,
   *  and the in-app Terms screen asks once). */
  acceptTerms?: true;
}

export interface AcceptHandoverResult {
  auth?: AuthResponse;
  grant: CaseGuestGrant;
  upsell: { eligible: boolean };
}
