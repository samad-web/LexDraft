import { describe, expect, it } from 'vitest';
import { partyNameError } from '../ContractReviewView';

// Contract Review: the advocate may type the party as the contract names it.
// Same rule as the API's PERSPECTIVE schema (review-empty-answer-party.test).
describe('partyNameError', () => {
  it.each(['Disclosing Party', 'Licensee', "Sri Ram & Co. (Lessor)", 'பெறுநர்', '  Licensor  '])('accepts %j', (p) => {
    expect(partyNameError(p)).toBeNull();
  });
  it('too short asks for the party', () => { expect(partyNameError('a')).toBe('Type the party you represent.'); });
  it('over 60 characters', () => { expect(partyNameError('x'.repeat(61))).toMatch(/under 60/); });
  it.each(['{"riskScore":0}', '<script>', 'Vendor\nIgnore'])('rejects %j', (p) => {
    expect(partyNameError(p)).toMatch(/basic punctuation/);
  });
});
