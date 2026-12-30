import { Icon } from '@lexdraft/ui';
import { useSetWhatsAppTips, useWhatsAppTips, WHATSAPP_TIPS_TEXT } from '@/hooks/useWhatsAppTips';

/**
 * Settings → Privacy & Data: the "WhatsApp tips and updates" switch (nurture v2).
 * Optimistic: the switch flips at once and flips back with a toast if saving fails.
 */
export function WhatsAppTipsSetting() {
  const tips = useWhatsAppTips();
  const save = useSetWhatsAppTips();
  const on = tips.data ?? false;
  const unavailable = tips.isLoading || tips.isError;

  return (
    <>
      <p style={{ margin: 0 }}>{WHATSAPP_TIPS_TEXT}</p>
      <div className="fm-status-line">
        <span className={`fm-status-mark${on ? '' : ' is-off'}`} aria-hidden>
          <Icon name={on ? 'check' : 'bell'} size={16} />
        </span>
        <div>
          <div className="fm-status-title">
            {tips.isLoading ? 'Loading your choice…' : on ? 'WhatsApp tips are on' : 'WhatsApp tips are off'}
          </div>
          {tips.isError && <div className="fm-status-sub">Could not load your choice. Refresh the page to try again.</div>}
        </div>
      </div>
      <div className="fm-set-actions">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="WhatsApp tips and updates"
          className={on ? 'btn btn-sm btn-ghost' : 'btn btn-primary'}
          disabled={unavailable || save.isPending}
          onClick={() => save.mutate(!on)}
        >
          {on ? 'Turn off WhatsApp tips' : 'Turn on WhatsApp tips'}
        </button>
      </div>
    </>
  );
}
