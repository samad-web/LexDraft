import { describe, expect, it } from 'vitest';
import { isOnlyGap } from '../drafts.service';

// A saved draft was titled "[advocate name to be provided]" (iPhone walk 12).
describe('draft titles skip lines that are only gaps', () => {
  it('skips bracket-only lines, with or without markdown', () => {
    expect(isOnlyGap('[advocate name to be provided]')).toBe(true);
    expect(isOnlyGap('**[Name]**')).toBe(true);
    expect(isOnlyGap('[ ]:')).toBe(true);
    expect(isOnlyGap('  [Date]  [Place] ')).toBe(true);
  });
  it('keeps real lines', () => {
    expect(isOnlyGap('LEGAL NOTICE')).toBe(false);
    expect(isOnlyGap('[Name], Advocate')).toBe(false);
    expect(isOnlyGap('Notice under Section 138')).toBe(false);
    expect(isOnlyGap('---')).toBe(false);
  });
});
