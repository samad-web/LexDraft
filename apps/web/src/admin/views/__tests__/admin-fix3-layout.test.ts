import { describe, expect, it } from 'vitest';
import { creditsWindowNote } from '../FirmCreditsCard';

describe('creditsWindowNote (P11: plan credits vs AI use per user)', () => {
  it('says the card counts this plan month and AI use counts 30 days of every grant', () => {
    const t = creditsWindowNote('2027-01-28T10:00:00Z');
    expect(t).toContain('Plan credits of this plan month (resets 28 Jan 2027)');
    expect(t).toContain('last 30 days');
  });
  it('has no reset day when there is none', () => {
    expect(creditsWindowNote(null)).toMatch(/^Plan credits of this plan month\. /);
  });
});
