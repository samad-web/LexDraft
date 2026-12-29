// The API's bare refusals ("Forbidden", "Forbidden: missing 'billing.view'")
// are for logs, not people. Shown as-is on a page opened from an old link or
// a typed URL, they read like a crash (iPhone check 2026-12-30).

export const NO_ACCESS_COPY = 'You do not have access to this page. Ask your firm admin if you need it.';

/** A readable message for a 403 whose text is the server's bare refusal; null keeps the server's own words. */
export function forbiddenCopy(status: number | undefined, message: string | null | undefined): string | null {
  if (status !== 403 || !message) return null;
  return /^Forbidden(: missing '[^']*')?$/.test(message.trim()) ? NO_ACCESS_COPY : null;
}
