// AI credit costs shown on buttons. Mirrors apps/api/src/lib/credit-costs.ts
// (ai-credits.test checks they match). 1 credit = one 400-word drafted page.
export const CREDIT_COSTS = {
  draft_chat: 0.5,
  matter_chat: 0.5,
  diary_assistant: 0.5,
  document_ask: 0.5,
  handwriting_read: 0.5,  // per handwritten page read (features/handwritten-notes.md)
  extract: 0.5,
  title_report: 0.5,
  check_missing: 1,
  research: 2,
  matter_intel: 2,
  format_read: 2,
  mock_arguments: 3,
  contract_review: 6,
} as const;

/** A balance as the credit meter writes it: "188", "188½", "½" (walk 12:
 *  More said "188.5 left" under a meter saying "188½"). */
export function creditAmount(n: number): string {
  if (n < 0) return `-${creditAmount(-n)}`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '').replace('.5', '½').replace(/^0½$/, '½');
}

/** "½ credit" / "1 credit" / "2½ credits". */
export function creditLabel(n: number): string {
  const whole = Math.floor(n);
  const half = n - whole >= 0.5;
  const num = whole === 0 && half ? '½' : `${whole}${half ? '½' : ''}`;
  return `${num} credit${n === 1 || (whole === 0 && half) ? '' : 's'}`;
}
