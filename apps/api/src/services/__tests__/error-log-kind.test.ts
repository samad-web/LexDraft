// Admin polish 2026-12-29: the Overview's "New errors" to-do and the error
// log's default view count only real faults (5xx, background jobs), not the
// normal 403 / 422 messages to users ("Agree to the Terms…").
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../db/client', () => ({ db: () => null }));

import { errorKindSql, isServerFault, serverFaultSql } from '../error-log.service';

/** A stand-in for postgres-js: sql('e') is an identifier, sql`` keeps its text. */
function fakeSql() {
  const render = (v: unknown): string => (typeof v === 'string' ? v : (v as { text: string }).text);
  const sql = (strings: TemplateStringsArray | string, ...values: unknown[]) => {
    if (typeof strings === 'string') return strings;
    return { text: strings.reduce((out, s, i) => out + s + (i < values.length ? render(values[i]) : ''), '') };
  };
  return sql as unknown as Parameters<typeof serverFaultSql>[0];
}
const text = (f: unknown) => (f as { text: string }).text.replace(/\s+/g, ' ');

describe('isServerFault', () => {
  it.each([
    [{ status: 500, method: 'GET' }, true],
    [{ status: 502, method: 'POST' }, true],
    [{ status: 503 }, true],
    [{ status: null, method: 'GET' }, true],
    [{ status: 500, method: 'JOB' }, true],
    [{ status: 200, method: 'JOB' }, true],
    [{ status: 403, method: 'POST' }, false],
    [{ status: 404, method: 'GET' }, false],
    [{ status: 422, method: 'POST' }, false],
    [{ status: 429, method: 'POST' }, false],
  ])('%o → %s', (row, want) => {
    expect(isServerFault(row)).toBe(want);
  });
});

describe('server fault SQL', () => {
  it('matches 5xx, no status or a job error on the alias', () => {
    expect(text(serverFaultSql(fakeSql(), 'x'))).toBe("(x.status is null or x.status >= 500 or coalesce(x.method, '') = 'JOB')");
  });
  it('faults / user messages / all', () => {
    const sql = fakeSql();
    expect(text(errorKindSql(sql, 'faults'))).toContain('e.status >= 500');
    expect(text(errorKindSql(sql, 'user'))).toMatch(/^not \(e\.status is null or e\.status >= 500/);
    expect(text(errorKindSql(sql, 'all'))).toBe('true');
    expect(text(errorKindSql(sql, undefined))).toBe('true');
  });
});
