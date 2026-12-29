// =============================================================================
// Server copy of renderDraftBlocks (apps/web/src/lib/draft-blocks.ts): turns a
// pipeline's block map into the document body the web shows, so a draft saved
// in the background (background-draft.service) reopens exactly as the
// advocate would have seen it. Keep the two in step. (It can't live in
// @lexdraft/types: the API runs compiled JS and that package is type-only.)
// =============================================================================

const BLOCK_HEADINGS: Record<string, string | null> = {
  // Opening / title-bearing blocks — rendered label-less.
  causeTitle: null,
  deedTitle: null,
  agreementTitle: null,
  title: null,
  header: null,
  deponent: null,
  appointment: null,
  willDeclaration: null,
  bondObligation: null,
  poaAppointment: null,
  opening: null,
  signature: null,
  execution: null,
  testimonium: null,
  attestation: null,

  // Substantive blocks — rendered with a proper heading.
  facts: 'FACTS',
  grounds: 'GROUNDS',
  prayer: 'PRAYER',
  verification: 'VERIFICATION',
  undertaking: 'UNDERTAKING',
  jurat: 'VERIFICATION',
  recital: 'RECITALS',
  recitals: 'RECITALS',
  operative: 'OPERATIVE PART',
  terms: 'TERMS',
  boilerplate: 'GENERAL',
  schedule: 'SCHEDULE',
  parties: 'PARTIES',
  preliminaryObjections: 'PRELIMINARY OBJECTIONS',
  paraWiseReply: 'REPLY ON MERITS',
  apprehension: 'APPREHENSION OF ARREST',
  submissions: 'SUBMISSIONS',
  infoSought: 'INFORMATION SOUGHT',
  demand: 'DEMAND',
  binding: 'BINDING / NON-BINDING',
  bequests: 'BEQUESTS',
  powers: 'POWERS',
  condition: 'CONDITION',
  close: 'DECLARATION',
};

/**
 * De-camelCase an unknown block key into an UPPER-CASED heading, so an
 * unmapped key never prints as a raw camelCase token. "someNewKey" -> "SOME NEW KEY".
 */
function fallbackHeading(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toUpperCase();
}

/** The heading for a block key: mapped value (which may be `null` = no heading),
 *  or a de-camelCased fallback for unknown keys. `undefined` return means the
 *  key is known and deliberately label-less. */
export function headingForBlock(key: string): string | null {
  if (key in BLOCK_HEADINGS) return BLOCK_HEADINGS[key] ?? null;
  return fallbackHeading(key);
}

/**
 * Assemble the drafting pipeline's block map into a single document body string,
 * preserving the given order, with correct forum-convention headings. Internal
 * block keys are NEVER emitted; opening/title blocks are rendered label-less.
 * Empty block values are skipped.
 */
export function renderDraftBlocks(blocks: Record<string, string>): string {
  return Object.entries(blocks)
    .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    .map(([k, v]) => {
      const heading = headingForBlock(k);
      const text = v.trim();
      return heading ? `${heading}\n\n${text}` : text;
    })
    .join('\n\n');
}
