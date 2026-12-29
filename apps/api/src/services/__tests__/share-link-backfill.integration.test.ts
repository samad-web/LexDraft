/**
 * Migration 0152, part 2: secure links made before 0141 get the document they
 * were made from (share_links.document_id), but only when exactly one
 * document of the same firm has the link's file name (as the API cleaned it)
 * and exact size and existed when the link was made. Ambiguous and unmatched
 * links are left alone and counted in the column comment. Then binning the
 * document revokes the old link like a new one.
 */
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { documentsService } from '../documents.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';

const MIGRATION = resolve(__dirname, '../../../migrations/0152_drafts_case_link_share_link_backfill.sql');

async function doc(firmId: string, fileName: string, size: number, createdAt: string, binned = false): Promise<string> {
  const [row] = await getIntegrationSql()<Array<{ id: string }>>`
    insert into documents (firm_id, case_label, name, type, file_name, file_mime, file_size, storage_key, created_at, deleted_at)
    values (${firmId}::uuid, '-', ${fileName.replace(/\.pdf$/, '')}, 'Other', ${fileName}, 'application/pdf', ${size},
            ${`firm/${firmId}/${crypto.randomUUID()}`}, ${createdAt}::timestamptz,
            ${binned ? new Date().toISOString() : null}::timestamptz)
    returning id`;
  return row!.id;
}

async function link(firmId: string, fileName: string, size: number, createdAt: string, documentId: string | null = null): Promise<string> {
  const [row] = await getIntegrationSql()<Array<{ id: string }>>`
    insert into share_links (firm_id, token_hash, storage_key, file_name, content_type, file_size, expires_at, created_at, document_id)
    values (${firmId}::uuid, ${crypto.randomBytes(16).toString('hex')}, ${`shares/${firmId}/${crypto.randomUUID()}`},
            ${fileName}, 'application/pdf', ${size}, now() + interval '7 days', ${createdAt}::timestamptz,
            ${documentId}::uuid)
    returning id`;
  return row!.id;
}

const docOf = async (linkId: string) =>
  (await getIntegrationSql()<Array<{ document_id: string | null }>>`
    select document_id from share_links where id = ${linkId}::uuid`)[0]!.document_id;

describe('0152: old secure links get their document', () => {
  it('matches only unambiguous links, counts the rest, re-runs safely, and binning then revokes them', async () => {
    const sql = getIntegrationSql();
    const firm = await seedFirm(`ShareBackfill ${Date.now()}`, 'Firm');
    const other = await seedFirm(`ShareBackfill other ${Date.now()}`, 'Firm');
    await seedUser(firm.id, { role: 'Firm Admin', systemRole: 'Firm Admin' });
    const before = '2026-12-01T10:00:00Z';
    const at = '2026-12-10T10:00:00Z';

    const plaint = await doc(firm.id, 'Plaint.pdf', 1000, before);
    await doc(other.id, 'Plaint.pdf', 1000, before); // another firm's: never a candidate
    await doc(firm.id, 'Notice.pdf', 500, before);
    const notice2 = await doc(firm.id, 'Notice.pdf', 500, before); // same file twice: ambiguous
    const order = await doc(firm.id, 'Order "final"/v2.pdf', 700, before);
    const bail = await doc(firm.id, 'Bail.pdf', 300, before, true); // already in the Bin
    await doc(firm.id, 'Late.pdf', 200, '2026-12-20T10:00:00Z'); // made after the link

    const lPlaint = await link(firm.id, 'Plaint.pdf', 1000, at);
    const lNotice = await link(firm.id, 'Notice.pdf', 500, at);
    // The API cleans " and / to spaces: 'Order "final"/v2.pdf' -> 'Order  final v2.pdf'.
    const lOrder = await link(firm.id, 'Order  final v2.pdf', 700, at);
    const lBail = await link(firm.id, 'Bail.pdf', 300, at);
    const lLate = await link(firm.id, 'Late.pdf', 200, at);
    const lResized = await link(firm.id, 'Plaint.pdf', 999, at);
    const lDone = await link(firm.id, 'Notice.pdf', 500, at, notice2);

    // The schema's own migration run (no links then) wrote a comment: start clean.
    await sql`comment on column share_links.document_id is null`;
    const file = await readFile(MIGRATION, 'utf8');
    await sql.unsafe(file);

    expect(await docOf(lPlaint)).toBe(plaint);
    expect(await docOf(lOrder)).toBe(order);
    expect(await docOf(lBail)).toBe(bail);
    expect(await docOf(lNotice)).toBeNull();
    expect(await docOf(lLate)).toBeNull();
    expect(await docOf(lResized)).toBeNull();
    expect(await docOf(lDone)).toBe(notice2);

    const comment = async () => (await sql<Array<{ c: string | null }>>`
      select col_description('share_links'::regclass,
        (select attnum from pg_attribute where attrelid = 'share_links'::regclass and attname = 'document_id')) as c`)[0]!.c;
    const first = await comment();
    expect(first).toMatch(/^0152 backfill .*: 3 link\(s\) with no document_id matched/);
    expect(first).toContain('1 ambiguous');
    expect(first).toContain('and 2 with no matching document');
    expect(first).toContain('1 of the matched links are still open while their document is already in the Bin');
    // Nothing is revoked by the migration itself.
    const [{ n } = { n: -1 }] = await sql<Array<{ n: number }>>`
      select count(*)::int as n from share_links where firm_id = ${firm.id}::uuid and revoked_at is not null`;
    expect(n).toBe(0);

    // Re-run: nothing changes, the first counts are kept.
    await sql.unsafe(file);
    expect(await docOf(lPlaint)).toBe(plaint);
    expect(await docOf(lNotice)).toBeNull();
    expect(await comment()).toBe(first);

    // Binning the document now revokes the old link.
    expect(await documentsService.remove(plaint, firm.id)).toBe(true);
    const [l] = await sql<Array<{ revoked_at: Date | null; revoked_reason: string | null }>>`
      select revoked_at, revoked_reason from share_links where id = ${lPlaint}::uuid`;
    expect(l!.revoked_at).not.toBeNull();
    expect(l!.revoked_reason).toBe('document_binned');
    // The ambiguous one is not touched by binning either copy.
    expect(await documentsService.remove(notice2, firm.id)).toBe(true);
    const [ln] = await sql<Array<{ revoked_at: Date | null }>>`
      select revoked_at from share_links where id = ${lNotice}::uuid`;
    expect(ln!.revoked_at).toBeNull();
  });
});
