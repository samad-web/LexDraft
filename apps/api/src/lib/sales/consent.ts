/**
 * Who may get which WhatsApp message (whatsapp-nurture-v2.md). Pure.
 *
 *  - MARKETING (tips, offers, nurture) needs recorded consent
 *    (crm_leads.whatsapp_consent_at), no "Stop promotions"
 *    (marketing_opt_out_at) and no STOP ALL (message_opt_in false).
 *  - UTILITY (their own demo, order or account) needs only message_opt_in.
 *  - A person on the lead page may write free text or send UTILITY; a MARKETING template needs consent there too.
 */
import type { SalesTemplateCategory } from '@lexdraft/types';

export type SkipReason =
  | 'no_whatsapp_consent' | 'marketing_opt_out' | 'template_not_approved' | 'marketing_cap'
  | 'consent_required' | 'contact_opted_out' | 'quiet_hours';

/** A message that must not (or cannot) go, for a reason that is not a fault. A flow step with onSendFail 'skip' moves on. */
export class SkipError extends Error {
  constructor(readonly reason: SkipReason, message?: string) {
    super(message ?? SKIP_TEXT[reason]);
    this.name = 'SkipError';
  }
}

export const SKIP_TEXT: Record<SkipReason, string> = {
  no_whatsapp_consent: 'No WhatsApp consent recorded for marketing messages',
  marketing_opt_out: 'The customer stopped promotions',
  template_not_approved: 'The WhatsApp template is not approved by Meta',
  marketing_cap: 'Marketing limit for this customer reached',
  consent_required: 'WhatsApp (Wasi) needs the customer\'s consent first',
  contact_opted_out: 'The customer opted out on WhatsApp',
  quiet_hours: 'Marketing messages are not sent between 9 pm and 9 am (IST). Try again in the morning.',
};

export const isSkip = (err: unknown): err is SkipError => err instanceof SkipError;

/**
 * Skips DifAi itself decides for a MARKETING message (no consent, "Stop
 * promotions", over the caps). A rule swallows only these; a Wasi refusal or a
 * template Meta has not approved is an error there, as before v2.
 */
export const DIFAI_MARKETING_SKIPS: ReadonlySet<SkipReason> = new Set(['no_whatsapp_consent', 'marketing_opt_out', 'marketing_cap', 'quiet_hours']);
export const isDifaiMarketingSkip = (err: unknown): err is SkipError => isSkip(err) && DIFAI_MARKETING_SKIPS.has(err.reason);

/**
 * The category a template counts as. Rows saved before migration 0146 may have
 * none: the same rule as that migration (demo messages and replies to someone
 * who wrote in are UTILITY, the rest MARKETING).
 */
export function templateCategory(t: { key: string; category?: string | null }): SalesTemplateCategory {
  if (t.category === 'MARKETING' || t.category === 'UTILITY') return t.category;
  return t.key === 'demo_confirmation' || t.key === 'demo_reminder' || t.key.startsWith('whatsapp_') ? 'UTILITY' : 'MARKETING';
}

export interface ConsentFields {
  message_opt_in: boolean;
  whatsapp_consent_at?: Date | null;
  marketing_opt_out_at?: Date | null;
}

/** Why an automated message of this category may not go to the lead, or null. STOP ALL is checked by the caller first. */
export function consentBlock(lead: ConsentFields, category: SalesTemplateCategory | null): SkipReason | null {
  if (category !== 'MARKETING') return null;
  if (lead.marketing_opt_out_at) return 'marketing_opt_out';
  if (!lead.whatsapp_consent_at) return 'no_whatsapp_consent';
  return null;
}

/** 'yes' when the lead may get marketing messages (the whatsappConsent condition). */
export const hasMarketingConsent = (lead: Omit<ConsentFields, 'message_opt_in'>) =>
  !!lead.whatsapp_consent_at && !lead.marketing_opt_out_at;
