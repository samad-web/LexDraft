/**
 * Terms of Service + Privacy Policy PDF by email (build-docs/features/legal-pack-email.md).
 * GET /admin/legal-pack/sends and POST /admin/legal-pack/resend.
 */
export type LegalPackReason = 'first_payment' | 'complimentary' | 'manual_resend';
export type LegalPackStatus = 'sent' | 'failed' | 'skipped';

export interface AdminLegalPackSend {
  id: string;
  userId: string | null;
  firmId: string | null;
  firmName: string | null;
  /** The address it went (or would have gone) to. */
  email: string;
  version: string;
  reason: LegalPackReason;
  status: LegalPackStatus;
  /** Why it failed or was skipped. */
  error: string | null;
  createdAt: string;
  sentAt: string | null;
}

export interface AdminLegalPackSends {
  /** TERMS_VERSION: the version a send must carry. */
  currentVersion: string;
  /** Whether the PDF on the server is ready to send (present and the current version). */
  document: { ready: boolean; version: string | null; effective: string | null; error: string | null };
  /** With ?firmId: the person it goes to (the firm's owner). */
  owner: { userId: string; email: string; name: string | null } | null;
  items: AdminLegalPackSend[];
}

export interface AdminLegalPackResendRequest { userId: string }

export interface AdminLegalPackResendResponse {
  status: LegalPackStatus;
  error: string | null;
  send: AdminLegalPackSend | null;
}
