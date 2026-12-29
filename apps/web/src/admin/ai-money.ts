// AI usage page money and labels (admin UX review 2026-12-29): ₹ everywhere,
// $ only as a small second figure, and every ₹ comes from ONE rate, the API's
// USD_INR (apps/api/src/lib/ai-pricing.ts), sent as `usdInr` or already
// applied in `estCostInr`. No second rate lives in the web app.

/** "₹3,550" (whole rupees, Indian grouping). */
export function fmtAiInr(inr: number): string {
  return `₹${Math.round(inr).toLocaleString('en-IN')}`;
}

/** "$42.26" (the small second figure). */
export function fmtAiUsd(usd: number): string {
  return `$${usd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** A $ amount in ₹ with the API's rate. */
export function usdToInr(usd: number, usdInr: number): number {
  return Math.round(usd * usdInr);
}

// Plain names for ai_token_usage.feature. Unknown keys fall back to
// "Snake case" → "Snake case" so a new feature never shows a raw key.
const FEATURE_LABELS: Record<string, string> = {
  drafting: 'Drafting',
  matter_chat: 'Case chat',
  diary_assistant: 'Diary assistant',
  draft_extract: 'Reading details from documents',
  matter_intel: 'Case insights',
  mock_arguments: 'Mock arguments',
  review: 'Contract review',
  title_report: 'Title reports',
  laws_search: 'Laws search',
  research: 'Research',
  translation: 'Translation',
};

export function aiFeatureLabel(feature: string | null | undefined): string {
  if (!feature) return '—';
  const known = FEATURE_LABELS[feature];
  if (known) return known;
  const words = feature.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : feature;
}
