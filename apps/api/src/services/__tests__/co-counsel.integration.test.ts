/**
 * Co-Counsel lockdown - real-Postgres coverage of
 * build-docs/features/co-counsel-lockdown.md. Test names carry the
 * acceptance-criterion number (AC1..AC9) they prove.
 *
 * Runs in the integration suite's throwaway schema (dropped afterwards), so
 * nothing is left behind in the database.
 */

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser, type SeededFirm, type SeededUser } from '../../__tests__/integration-fixtures';
import { assignmentsService } from '../assignments.service';
import { casesService } from '../cases.service';
import { clientsService } from '../clients.service';
import { coCounselService } from '../co-counsel.service';
import { getPlanState } from '../plan-status.service';
import { documentsService } from '../documents.service';
import { teamChatService, type Viewer } from '../team-chat.service';
import { invitationsService } from '../invitations.service';
import { teamChatRealtime, type TeamChatRefEvent } from '../team-chat-realtime';

const GUEST_PHONE = '+919876500001';
const OUTSIDER_PHONE = '+919876500002';
const NEW_PHONE = '+919876500003';

let firmA: SeededFirm;
let head: SeededUser;      // Managing Partner of firm A (refers matters)
let teammate: SeededUser;  // second advocate in firm A
let guestFirm: SeededFirm;
let guest: SeededUser;     // existing DifAi advocate in another firm
let outsider: SeededUser;  // someone the link gets forwarded to
let caseX: string;         // handed over
let caseY: string;         // never handed over
let docX: string;
let docY: string;

const actor = (u: SeededUser) => ({ id: u.id, role: u.role, isSuperadmin: false });
const viewer = (u: SeededUser): Viewer => ({
  id: u.id, firmId: u.firmId, role: u.role, isSuperadmin: false, auditActorId: u.id, auditActorEmail: u.email,
});

async function setVerifiedPhone(userId: string, phone: string) {
  await getIntegrationSql()`update users set phone = ${phone}, phone_verified_at = now() where id = ${userId}::uuid`;
}

async function shareLink(caseId: string, phone: string) {
  const r = await coCounselService.requestHandover({
    caseId, firmId: firmA.id, actor: actor(head), input: { target: { open: true, phone } },
  });
  return { id: r.id, token: r.shareToken! };
}

/** Same shape authService issues after Google + WhatsApp OTP. */
function signupToken(email: string, phone: string) {
  return jwt.sign(
    { purpose: 'google-signup', google: { sub: `sub-${phone}`, email, name: 'New Advocate', picture: null }, phone },
    `${process.env['JWT_SECRET']}:google-signup`,
    { expiresIn: '5m' },
  );
}

beforeAll(async () => {
  const sql = getIntegrationSql();
  firmA = await seedFirm('Referring Firm A');
  head = await seedUser(firmA.id, { role: 'Managing Partner' });
  teammate = await seedUser(firmA.id, { role: 'Associate' });
  guestFirm = await seedFirm('Guest Solo', 'Solo');
  guest = await seedUser(guestFirm.id, { role: 'Solo Advocate' });
  const outsiderFirm = await seedFirm('Outsider Solo', 'Solo');
  outsider = await seedUser(outsiderFirm.id, { role: 'Solo Advocate' });
  await setVerifiedPhone(guest.id, GUEST_PHONE);
  await setVerifiedPhone(outsider.id, OUTSIDER_PHONE);

  const base = { court: 'Madras HC', stage: 'Pleadings', client: 'Client A', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };
  caseX = (await casesService.create({ ...base, cnr: 'CNR/X/1', title: 'Handed v. Over' }, firmA.id)).id;
  caseY = (await casesService.create({ ...base, cnr: 'CNR/Y/1', title: 'Secret v. Matter' }, firmA.id)).id;
  docX = (await sql<Array<{ id: string }>>`
    insert into documents (firm_id, case_id, case_label, name, type) values (${firmA.id}::uuid, ${caseX}::uuid, 'X', 'Plaint X', 'Plaint') returning id`)[0]!.id;
  docY = (await sql<Array<{ id: string }>>`
    insert into documents (firm_id, case_id, case_label, name, type) values (${firmA.id}::uuid, ${caseY}::uuid, 'Y', 'Plaint Y', 'Plaint') returning id`)[0]!.id;
  await sql`insert into clients (firm_id, name) values (${firmA.id}::uuid, 'Firm A Client')`;
  await sql`
    insert into case_notes (firm_id, case_id, author_user_id, visibility, title, body) values
      (${firmA.id}::uuid, ${caseX}::uuid, ${head.id}::uuid, 'shared', 'Shared note', 'ok to share'),
      (${firmA.id}::uuid, ${caseX}::uuid, ${head.id}::uuid, 'private', 'Private note', 'internal only')`;
});

describe('co-counsel lockdown - real Postgres', () => {
  it('AC8: rejects a cross-firm existingUserId target (outside advocates only via a phone-bound link)', async () => {
    await expect(coCounselService.requestHandover({
      caseId: caseX, firmId: firmA.id, actor: actor(head), input: { target: { existingUserId: guest.id } },
    })).rejects.toMatchObject({ status: 400 });
  });

  it('AC9: in-firm teammate handoff still changes the lead at once', async () => {
    const r = await coCounselService.requestHandover({
      caseId: caseX, firmId: firmA.id, actor: actor(head), input: { target: { existingUserId: teammate.id } },
    });
    expect(r.status).toBe('accepted');
    expect((await assignmentsService.getCaseLead(caseX, firmA.id))?.id).toBe(teammate.id);
  });

  it('rejects a share link with an invalid or non-Indian number', async () => {
    await expect(shareLink(caseX, '+14155550100')).rejects.toMatchObject({ status: 400 });
    await expect(shareLink(caseX, '12345')).rejects.toMatchObject({ status: 400 });
  });

  it('AC2: a forwarded link is refused for a different verified number and stays usable', async () => {
    const link = await shareLink(caseX, GUEST_PHONE);
    await expect(coCounselService.acceptByTokenAsUser(link.token, outsider.id)).rejects.toMatchObject({ status: 403 });
    await expect(coCounselService.lookupInviteByToken(link.token)).resolves.toMatchObject({ phoneHint: '0001' });
  });

  it('AC3: an existing DifAi user with the matching number accepts onto their own account', async () => {
    const link = await shareLink(caseX, GUEST_PHONE);
    const res = await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    expect(res.grant).toMatchObject({ caseId: caseX, guestUserId: guest.id, status: 'active' });
    expect(res.auth).toBeUndefined();
    const [u] = await getIntegrationSql()<Array<{ firm_id: string }>>`select firm_id from users where id = ${guest.id}::uuid`;
    expect(u!.firm_id).toBe(guestFirm.id);
    // single use
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
  });

  it('AC1: the guest reaches the handed case only through the guest view - nothing else of firm A', async () => {
    const own = guest.firmId;
    const cases = await casesService.list({ firmId: own });
    expect(cases.map((c) => c.id)).not.toContain(caseX);
    expect(cases.map((c) => c.id)).not.toContain(caseY);
    expect(await casesService.get(caseX, own)).toBeUndefined();
    expect(await casesService.get(caseY, own)).toBeUndefined();
    expect(await documentsService.get(docX, own)).toBeUndefined();
    expect(await documentsService.get(docY, own)).toBeUndefined();
    expect((await documentsService.list(own)).map((d) => d.id)).not.toContain(docX);
    expect((await clientsService.list(own)).map((c) => c.name)).not.toContain('Firm A Client');

    const detail = await coCounselService.guestCaseDetail(guest.id, caseX);
    expect(detail.notes.map((n) => n.title)).toEqual(['Shared note']);
    expect(detail.documents.map((d) => d.name)).toEqual(['Plaint X']);
    await expect(coCounselService.guestCaseDetail(guest.id, caseY)).rejects.toMatchObject({ status: 404 });
  });

  it('AC6: in the matter chat the guest sees only messages from their grant date; firm members see all', async () => {
    const sql = getIntegrationSql();
    const [conv] = await sql<Array<{ id: string }>>`
      insert into conversations (firm_id, kind, case_id, created_by)
      values (${firmA.id}::uuid, 'matter', ${caseX}::uuid, ${teammate.id}::uuid) returning id`;
    await sql`
      insert into messages (firm_id, conversation_id, author_id, body, created_at)
      values (${firmA.id}::uuid, ${conv!.id}::uuid, ${teammate.id}::uuid, 'before guest joined', now() - interval '1 day')`;
    await sql`
      insert into messages (firm_id, conversation_id, author_id, body)
      values (${firmA.id}::uuid, ${conv!.id}::uuid, ${teammate.id}::uuid, 'after guest joined')`;
    await sql`update conversations set last_message_at = now() where id = ${conv!.id}::uuid`;

    const guestPage = await teamChatService.listMessages(viewer(guest), conv!.id);
    expect(guestPage.items.map((m) => m.body)).toEqual(['after guest joined']);
    const firmPage = await teamChatService.listMessages(viewer(teammate), conv!.id);
    expect(firmPage.items.map((m) => m.body)).toEqual(['before guest joined', 'after guest joined']);
  });

  it('AC4: revoke removes the case page, the guest list entry and the matter chat', async () => {
    const reqs = await coCounselService.listForFirm(firmA.id);
    const accepted = reqs.find((r) => r.status === 'accepted' && r.targetUserId === guest.id)!;
    const revoked = await coCounselService.revokeHandover(accepted.id, firmA.id, actor(head));
    expect(revoked.status).toBe('revoked');
    await expect(coCounselService.guestCaseDetail(guest.id, caseX)).rejects.toMatchObject({ status: 404 });
    expect(await coCounselService.listGuestCases(guest.id)).toEqual([]);
    const [conv] = await getIntegrationSql()<Array<{ id: string }>>`select id from conversations where case_id = ${caseX}::uuid`;
    await expect(teamChatService.listMessages(viewer(guest), conv!.id)).rejects.toMatchObject({ status: 404 });
    // firm member still in
    await expect(teamChatService.listMessages(viewer(teammate), conv!.id)).resolves.toBeTruthy();
  });

  it('AC4: only the requester or a firm head may revoke, and only accepted outside handovers', async () => {
    const link = await shareLink(caseX, GUEST_PHONE);
    await expect(coCounselService.revokeHandover(link.id, firmA.id, actor(head))).rejects.toMatchObject({ status: 409 });
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    await expect(coCounselService.revokeHandover(link.id, firmA.id, actor(teammate))).rejects.toMatchObject({ status: 403 });
    await expect(coCounselService.revokeHandover(link.id, guestFirm.id, actor(head))).rejects.toMatchObject({ status: 404 });
  });

  it('AC5: the guest can leave a matter, with the same effect as a revoke', async () => {
    await coCounselService.leaveGuestCase(guest.id, caseX);
    await expect(coCounselService.guestCaseDetail(guest.id, caseX)).rejects.toMatchObject({ status: 404 });
    await expect(coCounselService.leaveGuestCase(guest.id, caseX)).rejects.toMatchObject({ status: 404 });
    const reqs = await coCounselService.listForFirm(firmA.id);
    expect(reqs.filter((r) => r.targetUserId === guest.id && r.status === 'accepted')).toEqual([]);
  });

  it('AC7: a link past its 7 days shows Expired and can no longer be accepted', async () => {
    const link = await shareLink(caseX, GUEST_PHONE);
    await getIntegrationSql()`
      update invitations set expires_at = now() - interval '1 minute'
      where id = (select invitation_id from handover_requests where id = ${link.id}::uuid)`;
    const reqs = await coCounselService.listForFirm(firmA.id);
    expect(reqs.find((r) => r.id === link.id)?.status).toBe('expired');
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
  });

  it('a firm member opening their own firm\'s link is told to use their Cases list', async () => {
    const link = await shareLink(caseX, GUEST_PHONE);
    await setVerifiedPhone(teammate.id, '+919876500009');
    await expect(coCounselService.acceptByTokenAsUser(link.token, teammate.id)).rejects.toMatchObject({ status: 409 });
  });

  it('AC2/AC3 new advocate: wrong number creates no account; right number gets their own firm + one grant', async () => {
    const sql = getIntegrationSql();
    const link = await shareLink(caseY, NEW_PHONE);

    await expect(coCounselService.acceptByToken(link.token, {
      name: 'Wrong Person', signupToken: signupToken('wrong@integration.test', '+919876500004'), password: 'Longenough1!', acceptTerms: true,
    })).rejects.toMatchObject({ status: 403 });
    const [stray] = await sql<Array<{ n: number }>>`select count(*)::int as n from users where email = 'wrong@integration.test'`;
    expect(stray!.n).toBe(0);

    const res = await coCounselService.acceptByToken(link.token, {
      name: 'New Advocate', signupToken: signupToken('new@integration.test', NEW_PHONE), password: 'Longenough1!', acceptTerms: true,
    });
    expect(res.auth?.user.email).toBe('new@integration.test');
    // Owner 2026-11-18: the new co-counsel account has the password they chose.
    const [pw] = await sql<Array<{ password_hash: string }>>`select password_hash from users where email = 'new@integration.test'`;
    expect(await bcrypt.compare('Longenough1!', pw!.password_hash)).toBe(true);
    const [u] = await sql<Array<{ firm_id: string; acquired_via: string }>>`
      select firm_id, acquired_via from users where email = 'new@integration.test'`;
    expect(u!.firm_id).not.toBe(firmA.id);
    expect(u!.acquired_via).toBe('co_counsel_handover');
    expect((await coCounselService.listGuestCases(res.auth!.user.id)).map((c) => c.caseId)).toEqual([caseY]);
    expect(await casesService.get(caseX, u!.firm_id)).toBeUndefined();
  });
  it('guest-scope AC1-AC3 (owner 2026-11-19): a new guest gets no free plan, but the shared matter opens', async () => {
    const sql = getIntegrationSql();
    const phone = '+919876500011';
    const link = await shareLink(caseX, phone);
    const res = await coCounselService.acceptByToken(link.token, {
      name: 'Unpaid Guest', signupToken: signupToken('unpaid-guest@integration.test', phone), password: 'Longenough1!', acceptTerms: true,
    });
    const id = res.auth!.user.id;
    const [f] = await sql<Array<{ free_plan: boolean; trial_ends_at: Date | null; onboarded_at: Date | null }>>`
      select f.free_plan, f.trial_ends_at, u.onboarded_at from users u join firms f on f.id = u.firm_id where u.id = ${id}::uuid`;
    expect(f).toEqual({ free_plan: false, trial_ends_at: null, onboarded_at: null }); // AC1: no free launch plan
    expect((await getPlanState(id)).onboarded).toBe(false); // AC2: every plan-gated route answers onboarding_required
    const detail = await coCounselService.guestCaseDetail(id, caseX); // AC3: the shared matter still opens
    expect(detail).toBeTruthy();
    await expect(coCounselService.guestCaseDetail(id, caseY)).rejects.toMatchObject({ status: 404 });
  });
});

describe('one link, one person, one time (owner 2026-12-30)', () => {
  it('a link opens once: a second accept is refused, then nobody can open or claim it again, not even after the guest leaves', async () => {
    const base = { court: 'Madras HC', stage: 'Evidence', client: 'Client Z', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };
    const caseZ = (await casesService.create({ ...base, cnr: 'CNR/Z/1', title: 'Once v. Only' }, firmA.id)).id;
    const link = await shareLink(caseZ, GUEST_PHONE);

    // A second accept (double tap, second device) is refused. Two at the very
    // same moment are serialised by the row locks in claimInvite (invitation +
    // request `for update`); the local PGlite test database can't run two
    // connections at once, so this checks the sequential case.
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
    const grants = await getIntegrationSql()<Array<{ n: number }>>`
      select count(*)::int as n from case_guest_grants where case_id = ${caseZ}::uuid`;
    expect(grants[0]!.n).toBe(1);

    // Used: the public preview no longer opens, and nobody else can claim it.
    await expect(coCounselService.lookupInviteByToken(link.token)).rejects.toMatchObject({ status: 409 });
    await expect(coCounselService.acceptByTokenAsUser(link.token, outsider.id)).rejects.toMatchObject({ status: 409 });
    await expect(coCounselService.acceptByToken(link.token, {
      name: 'Late Comer', signupToken: signupToken('late@integration.test', '+919876500009'), password: 'Longenough1!', acceptTerms: true,
    })).rejects.toMatchObject({ status: 409 });
    const [stray] = await getIntegrationSql()<Array<{ n: number }>>`select count(*)::int as n from users where email = 'late@integration.test'`;
    expect(stray!.n).toBe(0);

    // The guest cannot pass the matter on: no share link from their side.
    await expect(coCounselService.requestHandover({
      caseId: caseZ, firmId: guestFirm.id, actor: actor(guest), input: { target: { open: true, phone: OUTSIDER_PHONE } },
    })).rejects.toMatchObject({ status: 404 });

    // After leaving, the old link stays dead; only firm A can send a new one.
    await coCounselService.leaveGuestCase(guest.id, caseZ);
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
    await expect(coCounselService.guestCaseView(guest.id, caseZ)).rejects.toMatchObject({ status: 404 });
  });
});

describe('security review fixes (2026-12-30)', () => {
  const base = { court: 'Madras HC', stage: 'Evidence', client: 'Client S', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };

  it('H1: Cancel kills the link: the recipient can no longer open or claim it', async () => {
    const caseC = (await casesService.create({ ...base, cnr: 'CNR/C/1', title: 'Cancelled v. Link' }, firmA.id)).id;
    const link = await shareLink(caseC, GUEST_PHONE);
    await coCounselService.cancelHandover(link.id, firmA.id, head.id);
    await expect(coCounselService.lookupInviteByToken(link.token)).rejects.toMatchObject({ status: 409 });
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
    expect(await coCounselService.listGuestCases(guest.id).then((l) => l.map((c) => c.caseId))).not.toContain(caseC);
  });

  it('H2 + H3: uploaded-file text never reaches the guest, and a deleted case disappears for them at once', async () => {
    const sql = getIntegrationSql();
    const caseD = (await casesService.create({ ...base, cnr: 'CNR/D/1', title: 'Deleted v. Matter' }, firmA.id)).id;
    await sql`
      insert into case_notes (firm_id, case_id, author_user_id, visibility, source, title, body, storage_key) values
        (${firmA.id}::uuid, ${caseD}::uuid, ${head.id}::uuid, 'shared', 'typed', 'Typed shared', 'hearing moved', null),
        (${firmA.id}::uuid, ${caseD}::uuid, ${head.id}::uuid, 'shared', 'uploaded', 'Client affidavit', 'FULL FILE TEXT', ${'notes/' + caseD + '/a.pdf'})`;
    const link = await shareLink(caseD, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    // (guestCaseDetail runs these in parallel; PGlite can't, so one by one.)
    await coCounselService.guestCaseView(guest.id, caseD);
    const notes = await coCounselService.listGuestNotes(guest.id, caseD);
    expect(notes.map((n) => n.title)).toEqual(['Typed shared']);
    expect(JSON.stringify(notes)).not.toContain('FULL FILE TEXT');

    expect(await casesService.remove(caseD, firmA.id)).toBe(true);
    await expect(coCounselService.guestCaseView(guest.id, caseD)).rejects.toMatchObject({ status: 404 });
    expect((await coCounselService.listGuestCases(guest.id)).map((c) => c.caseId)).not.toContain(caseD);
    expect(await coCounselService.listGuestNotes(guest.id, caseD)).toEqual([]);
    expect(await coCounselService.listGuestDocuments(guest.id, caseD)).toEqual([]);
  });

  it('H2: a link to a deleted case can no longer be opened or claimed', async () => {
    const caseE = (await casesService.create({ ...base, cnr: 'CNR/E/1', title: 'Gone v. Before' }, firmA.id)).id;
    const link = await shareLink(caseE, GUEST_PHONE);
    await casesService.remove(caseE, firmA.id);
    await expect(coCounselService.lookupInviteByToken(link.token)).rejects.toMatchObject({ status: 404 });
    await expect(coCounselService.acceptByTokenAsUser(link.token, guest.id)).rejects.toMatchObject({ status: 409 });
  });

  it('D1: member-invite pages ignore co-counsel links, and firm admins never see them in the invite list', async () => {
    const caseF = (await casesService.create({ ...base, cnr: 'CNR/F/1', title: 'Invite v. Page' }, firmA.id)).id;
    const link = await shareLink(caseF, GUEST_PHONE);
    await expect(invitationsService.lookupByToken(link.token)).rejects.toMatchObject({ status: 404 });
    await expect(invitationsService.join(link.token, outsider.id)).rejects.toMatchObject({ status: 404 });
    const listed = await invitationsService.list(firmA.id);
    expect(listed.some((i) => i.token === link.token)).toBe(false);
    // still a working co-counsel link
    await expect(coCounselService.lookupInviteByToken(link.token)).resolves.toMatchObject({ phoneHint: '0001' });
  });
});

describe('security review round 2 (2026-12-30)', () => {
  const base = { court: 'Madras HC', stage: 'Evidence', client: 'Client R', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };

  it('F1: Cancel after the guest accepted is refused and never hides an accepted handover; revoke still works', async () => {
    const caseR = (await casesService.create({ ...base, cnr: 'CNR/R/1', title: 'Race v. Cancel' }, firmA.id)).id;
    const link = await shareLink(caseR, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    await expect(coCounselService.cancelHandover(link.id, firmA.id, head.id)).rejects.toMatchObject({ status: 409 });
    const [hr] = await getIntegrationSql()<Array<{ status: string }>>`select status::text from handover_requests where id = ${link.id}::uuid`;
    expect(hr!.status).toBe('accepted');
    await coCounselService.revokeHandover(link.id, firmA.id, actor(head));
    await expect(coCounselService.guestCaseView(guest.id, caseR)).rejects.toMatchObject({ status: 404 });
  });

  it('F4: a link to a deleted case is refused before a new advocate account is made', async () => {
    const caseG = (await casesService.create({ ...base, cnr: 'CNR/G/1', title: 'Deleted v. First' }, firmA.id)).id;
    const link = await shareLink(caseG, '+919876500011');
    await casesService.remove(caseG, firmA.id);
    await expect(coCounselService.acceptByToken(link.token, {
      name: 'No Account', signupToken: signupToken('noaccount@integration.test', '+919876500011'), password: 'Longenough1!', acceptTerms: true,
    })).rejects.toMatchObject({ status: 409 });
    const [n] = await getIntegrationSql()<Array<{ n: number }>>`select count(*)::int as n from users where email = 'noaccount@integration.test'`;
    expect(n!.n).toBe(0);
  });

  it('F5: a link whose request was cancelled before the fix (invitation still pending) shows nothing and creates nothing', async () => {
    const sql = getIntegrationSql();
    const caseH = (await casesService.create({ ...base, cnr: 'CNR/H/1', title: 'Old v. Cancel' }, firmA.id)).id;
    const link = await shareLink(caseH, '+919876500012');
    // The pre-fix state: request cancelled, invitation left pending.
    await sql`update handover_requests set status = 'cancelled' where id = ${link.id}::uuid`;
    await expect(coCounselService.lookupInviteByToken(link.token)).rejects.toMatchObject({ status: 409 });
    await expect(coCounselService.acceptByToken(link.token, {
      name: 'Old Link', signupToken: signupToken('oldlink@integration.test', '+919876500012'), password: 'Longenough1!', acceptTerms: true,
    })).rejects.toMatchObject({ status: 409 });
    const [n] = await sql<Array<{ n: number }>>`select count(*)::int as n from users where email = 'oldlink@integration.test'`;
    expect(n!.n).toBe(0);
  });
});

describe('security review round 3 - low items (2026-12-30)', () => {
  const base = { court: 'Madras HC', stage: 'Arguments', client: 'Client L', status: 'Active' as const, next: '2026-12-01', type: 'civil' as const, visibleToClient: false };
  afterEach(() => { vi.restoreAllMocks(); });

  /** A matter with a chat, the teammate on it, and one message from before any guest. */
  async function matterWithChat(cnr: string, title: string) {
    const sql = getIntegrationSql();
    const caseId = (await casesService.create({ ...base, cnr, title }, firmA.id)).id;
    await sql`insert into case_assignments (case_id, user_id, role_on_case) values (${caseId}::uuid, ${teammate.id}::uuid, 'collaborator')`;
    const [conv] = await sql<Array<{ id: string }>>`
      insert into conversations (firm_id, kind, case_id, created_by)
      values (${firmA.id}::uuid, 'matter', ${caseId}::uuid, ${teammate.id}::uuid) returning id`;
    const [old] = await sql<Array<{ id: string }>>`
      insert into messages (firm_id, conversation_id, author_id, body, created_at)
      values (${firmA.id}::uuid, ${conv!.id}::uuid, ${teammate.id}::uuid, 'internal strategy before the guest', now() - interval '1 day')
      returning id`;
    return { caseId, convId: conv!.id, oldId: old!.id };
  }

  function capturePublish() {
    const sent: Array<{ to: string[]; event: TeamChatRefEvent }> = [];
    vi.spyOn(teamChatRealtime, 'publish').mockImplementation(async (to, event) => { sent.push({ to: [...to], event }); });
    return sent;
  }

  it('L1: a reply quoting a message from before the grant shows the guest no quote (list and live), and a guest cannot quote one', async () => {
    const { caseId, convId, oldId } = await matterWithChat('CNR/L/1', 'Quote v. Leak');
    const link = await shareLink(caseId, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);

    const sent = capturePublish();
    const reply = await teamChatService.sendMessage(viewer(teammate), convId, { body: 'see above', replyToId: oldId });
    expect(reply.replyTo?.body).toBe('internal strategy before the guest');

    const guestMsg = (await teamChatService.listMessages(viewer(guest), convId)).items.find((m) => m.id === reply.id)!;
    expect(guestMsg.body).toBe('see above');
    expect(guestMsg.replyTo).toBeNull();
    const firmMsg = (await teamChatService.listMessages(viewer(teammate), convId)).items.find((m) => m.id === reply.id)!;
    expect(firmMsg.replyTo?.body).toBe('internal strategy before the guest');

    // Live: the guest's event is built with their grant time, the firm's without.
    const forGuest = sent.find((e) => e.to.includes(guest.id))!;
    const forFirm = sent.find((e) => e.to.includes(teammate.id))!;
    expect(forGuest.to).not.toContain(teammate.id);
    const guestFrame = await teamChatRealtime.toStreamEvent(forGuest.event);
    const firmFrame = await teamChatRealtime.toStreamEvent(forFirm.event);
    expect(guestFrame && 'message' in guestFrame ? guestFrame.message.replyTo : 'missing').toBeNull();
    expect(firmFrame && 'message' in firmFrame ? firmFrame.message.replyTo?.body : null).toBe('internal strategy before the guest');

    await expect(teamChatService.sendMessage(viewer(guest), convId, { body: 'what was this?', replyToId: oldId }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('L2: editing or deleting a message sent before the grant sends the guest nothing', async () => {
    const { caseId, convId } = await matterWithChat('CNR/L/2', 'Edit v. Push');
    const early = await teamChatService.sendMessage(viewer(teammate), convId, { body: 'draft view, firm only' });
    await getIntegrationSql()`update messages set created_at = now() - interval '2 minutes' where id = ${early.id}::uuid`;
    const link = await shareLink(caseId, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);

    const sent = capturePublish();
    await teamChatService.editMessage(viewer(teammate), early.id, 'edited view, still firm only', undefined);
    await teamChatService.deleteMessage(viewer(teammate), early.id, 'everyone');
    const updates = sent.filter((e) => e.event.type === 'message.updated');
    expect(updates.length).toBeGreaterThan(0);
    expect(updates.flatMap((e) => e.to)).not.toContain(guest.id);
    expect(updates.flatMap((e) => e.to)).toContain(teammate.id);

    // A message sent after the grant still reaches the guest.
    sent.length = 0;
    await teamChatService.sendMessage(viewer(teammate), convId, { body: 'welcome aboard' });
    expect(sent.flatMap((e) => e.to)).toContain(guest.id);
  });

  it('L3: the public link preview has no note; the guest sees it after accepting', async () => {
    const caseId = (await casesService.create({ ...base, cnr: 'CNR/L/3', title: 'Note v. Preview' }, firmA.id)).id;
    const r = await coCounselService.requestHandover({
      caseId, firmId: firmA.id, actor: actor(head),
      input: { target: { open: true, phone: GUEST_PHONE }, reason: 'Client wants to settle for 4 lakh; appear Monday' },
    });
    const preview = await coCounselService.lookupInviteByToken(r.shareToken!);
    expect(JSON.stringify(preview)).not.toContain('4 lakh');
    expect(preview).not.toHaveProperty('reason');
    await coCounselService.acceptByTokenAsUser(r.shareToken!, guest.id);
    expect((await coCounselService.guestCaseView(guest.id, caseId)).note).toBe('Client wants to settle for 4 lakh; appear Monday');
  });

  it('L4: a new advocate accepting with the Terms box ticked is not asked for Terms again', async () => {
    const caseId = (await casesService.create({ ...base, cnr: 'CNR/L/4', title: 'Terms v. Twice' }, firmA.id)).id;
    const phone = '+919876500014';
    const link = await shareLink(caseId, phone);
    const res = await coCounselService.acceptByToken(link.token, {
      name: 'Terms Once', signupToken: signupToken('terms-once@integration.test', phone), password: 'Longenough1!', acceptTerms: true,
    }, { ip: '203.0.113.9', userAgent: 'vitest' });
    expect(res.auth!.user.needsTermsAcceptance).toBeFalsy();
    // No plan yet: the web app opens the guest-only view at once.
    expect(res.auth!.user.needsOnboarding).toBe(true);
    const [c] = await getIntegrationSql()<Array<{ n: number; ip: string | null }>>`
      select count(*)::int as n, max(ip::text) as ip from consent_log
      where user_id = ${res.auth!.user.id}::uuid and granted`;
    expect(c!.n).toBe(1);
    expect(c!.ip).toContain('203.0.113.9');
    expect((await getPlanState(res.auth!.user.id)).termsAccepted).toBe(true);

    // An accept page from before the box: the account is made, nothing is
    // recorded, and the in-app Terms screen asks once.
    const phone2 = '+919876500015';
    const link2 = await shareLink(caseId, phone2);
    const old = await coCounselService.acceptByToken(link2.token, {
      name: 'Old App', signupToken: signupToken('old-app@integration.test', phone2), password: 'Longenough1!',
    });
    expect(old.grant.status).toBe('active');
    const [c2] = await getIntegrationSql()<Array<{ n: number }>>`
      select count(*)::int as n from consent_log where user_id = ${old.auth!.user.id}::uuid`;
    expect(c2!.n).toBe(0);
    expect((await getPlanState(old.auth!.user.id)).termsAccepted).toBe(false);
  });

  it('L4b: the service never records Terms without the tick, whoever calls it', async () => {
    const caseId = (await casesService.create({ ...base, cnr: 'CNR/L/4B', title: 'Terms v. Proof' }, firmA.id)).id;
    const phone = '+919876500016';
    const link = await shareLink(caseId, phone);
    const res = await coCounselService.acceptByToken(link.token, {
      name: 'No Tick', signupToken: signupToken('no-tick@integration.test', phone), password: 'Longenough1!',
      acceptTerms: false as unknown as true,
    });
    const [c] = await getIntegrationSql()<Array<{ n: number }>>`
      select count(*)::int as n from consent_log where user_id = ${res.auth!.user.id}::uuid`;
    expect(c!.n).toBe(0);
  });

  it('L5: an outside advocate without an active grant is not listed as a member of the matter chat', async () => {
    const { caseId, convId } = await matterWithChat('CNR/L/5', 'Members v. Stale');
    const link = await shareLink(caseId, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    const listed = async () => (await teamChatService.getMatterDiscussion(viewer(teammate), caseId));
    let d = await listed();
    expect(d.assignees.map((a) => a.userId)).toContain(guest.id);
    expect(d.conversation?.members.map((m) => m.userId)).toContain(guest.id);
    // Grant ended but the assignment row left behind.
    await getIntegrationSql()`update case_guest_grants set status = 'revoked', revoked_at = now() where case_id = ${caseId}::uuid and guest_user_id = ${guest.id}::uuid`;
    d = await listed();
    expect(d.assignees.map((a) => a.userId)).not.toContain(guest.id);
    expect(d.conversation?.members.map((m) => m.userId)).not.toContain(guest.id);
    expect(d.conversation?.members.map((m) => m.userId)).toContain(teammate.id);
    await expect(teamChatService.getMatterDiscussion(viewer(guest), caseId)).rejects.toMatchObject({ status: 404 });
    expect(convId).toBeTruthy();

    // Adding someone to the matter: the stale guest is not told the thread changed.
    const sent = capturePublish();
    await teamChatService.publishMatterUpdate(caseId);
    expect(sent.flatMap((e) => e.to)).toContain(teammate.id);
    expect(sent.flatMap((e) => e.to)).not.toContain(guest.id);
  });

  it('L1b: a guest editing or deleting their own reply gets no pre-grant quote back', async () => {
    const sql = getIntegrationSql();
    const { caseId, convId, oldId } = await matterWithChat('CNR/L/6', 'Own v. Quote');
    const link = await shareLink(caseId, GUEST_PHONE);
    await coCounselService.acceptByTokenAsUser(link.token, guest.id);
    // A reply made before this fix (quoting a pre-grant message).
    const [mine] = await sql<Array<{ id: string }>>`
      insert into messages (firm_id, conversation_id, author_id, body, reply_to_id)
      values (${firmA.id}::uuid, ${convId}::uuid, ${guest.id}::uuid, 'my reply', ${oldId}::uuid) returning id`;
    capturePublish();
    const edited = await teamChatService.editMessage(viewer(guest), mine!.id, 'my reply, edited', undefined);
    expect(edited.replyTo).toBeNull();
    const same = await teamChatService.editMessage(viewer(guest), mine!.id, 'my reply, edited', undefined);
    expect(same.replyTo).toBeNull();
    const deleted = await teamChatService.deleteMessage(viewer(guest), mine!.id, 'everyone');
    expect(deleted?.replyTo).toBeNull();
    const again = await teamChatService.deleteMessage(viewer(guest), mine!.id, 'everyone');
    expect(again?.replyTo).toBeNull();
    // The firm still sees the quote.
    const firmView = (await teamChatService.listMessages(viewer(teammate), convId)).items.find((m) => m.id === mine!.id)!;
    expect(firmView.replyTo?.id).toBe(oldId);
  });
});
