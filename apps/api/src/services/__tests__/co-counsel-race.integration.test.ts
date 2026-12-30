/**
 * Co-counsel links under real concurrency (owner 2026-12-30: "the link should
 * be openable only one time"). Needs a real Postgres: PGlite can't run two
 * connections at once, so these run only when CONCURRENT_DB=1.
 *
 *   CONCURRENT_DB=1 TEST_DATABASE_URL=postgres://... pnpm exec vitest run \
 *     -c vitest.integration.config.ts src/services/__tests__/co-counsel-race.integration.test.ts
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';
import { casesService } from '../cases.service';
import { coCounselService } from '../co-counsel.service';

const GUEST_PHONE = '+919876511001';
const ROUNDS = 12;
// Generous: the database may be far away (a tunnel), each round is ~15 queries.
const SLOW = 300_000;
const DELAY_STEP = Number(process.env['RACE_DELAY_STEP'] ?? 60);

let firmA: SeededFirm;
let head: SeededUser;
let guest: SeededUser;

const actor = (u: SeededUser) => ({ id: u.id, role: u.role, isSuperadmin: false });
const base = { court: 'Madras HC', stage: 'Evidence', client: 'Client', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };

async function freshLink(i: number) {
  const caseId = (await casesService.create({ ...base, cnr: `CNR/RACE/${i}/${Date.now()}`, title: `Race ${i}` }, firmA.id)).id;
  const r = await coCounselService.requestHandover({
    caseId, firmId: firmA.id, actor: actor(head), input: { target: { open: true, phone: GUEST_PHONE } },
  });
  return { caseId, id: r.id, token: r.shareToken! };
}

describe.skipIf(process.env['CONCURRENT_DB'] !== '1')('co-counsel links under real concurrency', () => {
  beforeAll(async () => {
    firmA = await seedFirm('Race Firm A');
    head = await seedUser(firmA.id, { role: 'Managing Partner' });
    const guestFirm = await seedFirm('Race Guest', 'Solo');
    guest = await seedUser(guestFirm.id, { role: 'Solo Advocate' });
    await getIntegrationSql()`update users set phone = ${GUEST_PHONE}, phone_verified_at = now() where id = ${guest.id}::uuid`;
  }, SLOW);

  it(`two accepts at the same moment: exactly one wins, one grant (${ROUNDS} rounds)`, async () => {
    const sql = getIntegrationSql();
    for (let i = 0; i < ROUNDS; i++) {
      const link = await freshLink(i);
      const r = await Promise.allSettled([
        coCounselService.acceptByTokenAsUser(link.token, guest.id),
        coCounselService.acceptByTokenAsUser(link.token, guest.id),
        coCounselService.acceptByTokenAsUser(link.token, guest.id),
      ]);
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      for (const x of r) if (x.status === 'rejected') expect(x.reason).toMatchObject({ status: 409 });
      const [g] = await sql<Array<{ n: number }>>`select count(*)::int as n from case_guest_grants where case_id = ${link.caseId}::uuid`;
      expect(g!.n).toBe(1);
    }
  }, SLOW);

  it(`cancel and accept at the same moment: never "cancelled" with access, never a deadlock (${ROUNDS} rounds)`, async () => {
    const sql = getIntegrationSql();
    let accepted = 0; let cancelled = 0;
    for (let i = 0; i < ROUNDS; i++) {
      const link = await freshLink(100 + i);
      // Stagger the cancel a little more each round, so both orders happen:
      // cancel first, accept first, and the two inside each other's transaction.
      const delay = (i * DELAY_STEP) % (DELAY_STEP * ROUNDS);
      const later = <T,>(f: () => Promise<T>) => new Promise<T>((res, rej) => setTimeout(() => f().then(res, rej), delay));
      const [acceptR, cancelR] = await Promise.allSettled([
        coCounselService.acceptByTokenAsUser(link.token, guest.id),
        later(() => coCounselService.cancelHandover(link.id, firmA.id, head.id)),
      ]);
      // Exactly one of them succeeds; the other gets a clean 409 (no deadlock 500).
      expect([acceptR, cancelR].filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      for (const x of [acceptR, cancelR]) if (x.status === 'rejected') expect(x.reason).toMatchObject({ status: 409 });

      const [state] = await sql<Array<{ req: string; inv: string; grants: number }>>`
        select hr.status::text as req, i.status::text as inv,
               (select count(*)::int from case_guest_grants g where g.case_id = hr.case_id and g.status = 'active') as grants
        from handover_requests hr join invitations i on i.id = hr.invitation_id
        where hr.id = ${link.id}::uuid`;
      if (acceptR.status === 'fulfilled') {
        accepted++;
        expect(state).toEqual({ req: 'accepted', inv: 'accepted', grants: 1 });
      } else {
        cancelled++;
        expect(state).toEqual({ req: 'cancelled', inv: 'cancelled', grants: 0 });
      }
    }
    expect(accepted + cancelled).toBe(ROUNDS);
    // Both outcomes must actually have been exercised.
    expect(accepted).toBeGreaterThan(0);
    expect(cancelled).toBeGreaterThan(0);
    console.log(`cancel vs accept: ${accepted} accepted, ${cancelled} cancelled`);
  }, SLOW);
});
