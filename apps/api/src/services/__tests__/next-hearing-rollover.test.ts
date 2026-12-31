/**
 * Walk 16: ABC v. XYZ kept "Next Date 30 Dec · Yesterday" (Cases "Date
 * passed", Home "No next date") while its Hearings tab showed 8 Jan. A passed
 * next date now moves on to the case's next hearing on record, nightly and at
 * boot. The SQL itself was checked on Postgres 19 (moves passed dates with a
 * later non-adjourned hearing, keeps the rest, idempotent).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rolloverPastNextHearings } from '../hearings.service';

const src = (p: string) => readFileSync(resolve(__dirname, '..', '..', p), 'utf8');

describe('next date rollover', () => {
  it('moves only passed next dates to the earliest later, non-adjourned hearing, by India date', async () => {
    let text = '';
    const fake = ((strings: TemplateStringsArray) => {
      text = strings.join('?');
      return Promise.resolve([{ id: 'a' }, { id: 'b' }]);
    }) as unknown as Parameters<typeof rolloverPastNextHearings>[0];
    expect(await rolloverPastNextHearings(fake)).toBe(2);
    expect(text).toMatch(/now\(\) at time zone 'Asia\/Kolkata'/);
    expect(text).toMatch(/h\.hearing_date >= today\.d/);
    expect(text).toMatch(/h\.outcome is distinct from 'adjourned'/);
    expect(text).toMatch(/c\.deleted_at is null\s+and c\.next_hearing is not null\s+and c\.next_hearing < today\.d/);
  });
  it('runs just after midnight and at 06:05 IST, and once at boot', () => {
    expect(src('services/jobs.service.ts')).toMatch(/jobs\.register\('cases\.nextHearing\.rollover'[\s\S]*?\{ cron: '5 0,6 \* \* \*', tz: 'Asia\/Kolkata' \}\);/);
    expect(src('index.ts')).toMatch(/rolloverPastNextHearings\(sql\)/);
  });
});
