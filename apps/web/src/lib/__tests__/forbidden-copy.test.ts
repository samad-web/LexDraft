import { describe, expect, it } from 'vitest';
import { NO_ACCESS_COPY, forbiddenCopy } from '../forbidden-copy';

describe('403 wording', () => {
  it('bare server refusals become a readable message', () => {
    expect(forbiddenCopy(403, 'Forbidden')).toBe(NO_ACCESS_COPY);
    expect(forbiddenCopy(403, "Forbidden: missing 'firm.dashboard.view'")).toBe(NO_ACCESS_COPY);
  });
  it('specific 403 messages and other statuses keep their own words', () => {
    expect(forbiddenCopy(403, 'Only the case owner can delete this case')).toBeNull();
    expect(forbiddenCopy(403, 'Forbidden: link expired')).toBeNull();
    expect(forbiddenCopy(404, 'Forbidden')).toBeNull();
    expect(forbiddenCopy(403, undefined)).toBeNull();
  });
});
