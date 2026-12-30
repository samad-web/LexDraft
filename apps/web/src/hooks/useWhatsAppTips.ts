/**
 * WhatsApp set-up tips consent (nurture v2, 2026-12-29).
 *
 * The choice lives in the DPDP consent ledger: read from
 * `GET /me/dpdp/consents` (newest first) and written with
 * `POST /me/dpdp/consent {consentType:'whatsapp_updates', consentVersion:'v2' (v1 until 2026-12-30: the narrower "set-up tips" text), granted}`.
 * The api copies the latest choice onto the sales lead (crm_leads.whatsapp_consent_at).
 *
 * Used by the Settings switch (Privacy & Data) and the one-tap card on the
 * plan-choice screen. The sign-up forms never ask (owner removed that box on
 * 2026-12-25, e08ba0d).
 */

import { useMutation, useQuery, useQueryClient, type MutationOptions, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useUIStore, type ToastModel } from '@/store/ui';
import { CONSENTS_KEY, fetchConsents, type ConsentRecord } from '@/hooks/useDpdp';

export const WHATSAPP_CONSENT_TYPE = 'whatsapp_updates';
export const WHATSAPP_CONSENT_VERSION = 'v2';
/** Shown next to the switch; the consent the user gives is to exactly this text. */
export const WHATSAPP_TIPS_TEXT =
  'Send me DifAi set-up tips, short practice tips and occasional news about DifAi features and plans on WhatsApp at my number (at most 1 a day and 3 a week). I can reply STOP at any time.';

export const WHATSAPP_TIPS_TOAST = {
  on: 'WhatsApp tips are on. Reply STOP at any time to stop them.',
  off: 'WhatsApp tips are off.',
  failed: 'Could not save your WhatsApp choice. Please try again.',
} as const;

type ConsentList = { items: ConsentRecord[] };

/** The user's current choice: the newest `whatsapp_updates` record wins; none = off. */
export function whatsAppTipsOn(items: readonly ConsentRecord[] | undefined): boolean {
  let latest: ConsentRecord | undefined;
  for (const r of items ?? []) {
    if (r.consentType !== WHATSAPP_CONSENT_TYPE) continue;
    if (!latest || Date.parse(r.createdAt) > Date.parse(latest.createdAt)) latest = r;
  }
  return latest?.granted ?? false;
}

const OPTIMISTIC_PREFIX = 'optimistic-whatsapp-';

/**
 * Mutation options with an optimistic update: a provisional ledger row is put
 * at the top of the consents cache straight away, removed again if the POST
 * fails (with an error toast), and the list is refetched either way.
 * Exported separately so it can be tested without a DOM.
 */
export function whatsAppTipsMutationOptions(
  qc: QueryClient,
  notify: (t: ToastModel) => void,
): MutationOptions<ConsentRecord, Error, boolean, { optimisticId: string }> {
  return {
    mutationFn: (granted) =>
      api.post<ConsentRecord>('/me/dpdp/consent', {
        consentType: WHATSAPP_CONSENT_TYPE,
        consentVersion: WHATSAPP_CONSENT_VERSION,
        granted,
      }),
    onMutate: async (granted) => {
      await qc.cancelQueries({ queryKey: CONSENTS_KEY });
      const optimisticId = `${OPTIMISTIC_PREFIX}${Date.now()}`;
      const row: ConsentRecord = {
        id: optimisticId,
        userId: null,
        firmId: null,
        consentType: WHATSAPP_CONSENT_TYPE,
        consentVersion: WHATSAPP_CONSENT_VERSION,
        granted,
        ip: null,
        userAgent: null,
        createdAt: new Date().toISOString(),
      };
      qc.setQueryData<ConsentList>(CONSENTS_KEY, (old) => ({ items: [row, ...(old?.items ?? [])] }));
      return { optimisticId };
    },
    onError: (_err, _granted, ctx) => {
      // Roll back only the row this attempt added, so the cache returns to
      // exactly what the server last said.
      if (ctx) {
        qc.setQueryData<ConsentList>(CONSENTS_KEY, (old) =>
          old ? { items: old.items.filter((r) => r.id !== ctx.optimisticId) } : old,
        );
      }
      notify({ type: 'vermillion', text: WHATSAPP_TIPS_TOAST.failed });
    },
    onSuccess: (_rec, granted) => {
      notify({ type: 'sage', text: granted ? WHATSAPP_TIPS_TOAST.on : WHATSAPP_TIPS_TOAST.off });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: CONSENTS_KEY }),
  };
}

/** Current choice (shares the consents cache with Settings' consent history). */
export function useWhatsAppTips() {
  return useQuery({
    queryKey: CONSENTS_KEY,
    queryFn: fetchConsents,
    select: (r) => whatsAppTipsOn(r.items),
  });
}

export function useSetWhatsAppTips() {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  return useMutation(whatsAppTipsMutationOptions(qc, showToast));
}
