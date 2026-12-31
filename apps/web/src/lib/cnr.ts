// A case typed in without a CNR is saved with an internal placeholder
// ("TEMP-20261226-1101", NewCaseModal / NewClientModal). It is for matching
// only and must never be shown as the case number (iPhone check 2026-12-30:
// client page showed it).

/** True for a blank CNR or an internal TEMP- placeholder. */
export function isPlaceholderCnr(cnr: string | null | undefined): boolean {
  const v = (cnr ?? '').trim();
  return v === '' || /^TEMP-/i.test(v);
}

/** The CNR to show people: '' for blank / placeholder, else as stored. */
export function shownCnr(cnr: string | null | undefined): string {
  return isPlaceholderCnr(cnr) ? '' : (cnr ?? '').trim();
}

/** One example CNR wherever a CNR is typed (walk 15 saw two different ones). */
export const CNR_EXAMPLE = 'e.g. ABCD010012342026';
