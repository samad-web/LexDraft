/**
 * The name a WhatsApp message greets a lead by (whatsapp-nurture-v2.md).
 * Lead names come from sign-up forms and WhatsApp profiles, so they can be
 * "ADV. RAVI KUMAR", "adv ravi 2", a phone number or an emoji. Pure.
 */

// "Adv." / "ADV" / "Advocate" in front, but not the start of a name like "Adviti".
const TITLE = /^(?:\(?\s*(?:advocate|advt|adv)(?:\s*\.\s*|\s*\)\s*|\s*[-:,]\s*|\s+|$))+/i;

/** "ADV. RAVI KUMAR" -> "Ravi". Falls back to "there" ("Hi there"). */
export function cleanFirstName(name: string | null | undefined): string {
  const stripped = String(name ?? '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[0-9+]/g, ' ')
    .trim()
    .replace(TITLE, '')
    .trim();
  // Keep letters (any script), marks and inner apostrophes / hyphens only.
  const words = stripped.split(/[\s,._/|()[\]{}]+/).map((w) => w.replace(/[^\p{L}\p{M}'-]/gu, '').replace(/^['-]+|['-]+$/g, '')).filter(Boolean);
  // Skip titles and initials ("R. Kumar" greets Kumar).
  const first = words.find((w) => w.length >= 2 && !/^(adv|advocate|advt|mr|mrs|ms|dr|shri|smt|sri)$/i.test(w));
  if (!first) return 'there';
  return first.charAt(0).toLocaleUpperCase('en-IN') + first.slice(1).toLocaleLowerCase('en-IN');
}
