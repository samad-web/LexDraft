// Build-time switches for web features that are built but not yet switched on.
// Change a value here and deploy to turn the feature on or off.

/**
 * The one-tap "Get 3 short set-up tips on WhatsApp?" card on the plan-choice
 * screen after sign-up (nurture v2, 2026-12-29). OFF until the owner decides:
 * the sign-up WhatsApp box was removed on 2026-12-25 ("remove this", e08ba0d),
 * so this card must not appear before an explicit go-ahead. The Settings
 * switch (Privacy & Data) is not behind this flag.
 */
export const WHATSAPP_TIPS_CARD_ENABLED = false;
