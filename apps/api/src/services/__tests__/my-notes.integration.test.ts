/**
 * my-notes (0171): notes that are not on a case yet, the "My notes" list,
 * adding a note to a case later, and taking it off again.
 */
import { describe, expect, it } from 'vitest';
import { caseNotesService, likePattern, noteKeyPrefix } from '../case-notes.service';
import { dpdpService } from '../dpdp.service';
import { addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate } from '../../__tests__/access-harness';
import type { SeededUser } from '../../__tests__/integration-fixtures';
import { getIntegrationSql } from '../../__tests__/integration-db';

const ctx = (firmId: string, u: SeededUser) => ({ firmId, viewerUserId: u.id });

describe('my notes', () => {
  it('a note with no case is private and only its author sees it', async () => {
    const f = await seedAccessFirm('loose');
    const c = ctx(f.firm.id, f.advA);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'Ask the client for the sale deed', visibility: 'shared' }, c));
    expect(note).toBeDefined();
    expect(note!.caseId).toBeNull();
    expect(note!.visibility).toBe('private'); // asked for shared, forced private
    const mine = await asUser(f.advA.id, () => caseNotesService.mine(c));
    expect(mine.map((n) => n.id)).toContain(note!.id);
    // Another advocate, and a Firm Admin, never see it.
    for (const u of [f.advB, f.admin]) {
      expect(await asUser(u.id, () => caseNotesService.get(note!.id, ctx(f.firm.id, u)))).toBeUndefined();
      expect((await asUser(u.id, () => caseNotesService.mine(ctx(f.firm.id, u)))).map((n) => n.id)).not.toContain(note!.id);
      expect(await asUser(u.id, () => caseNotesService.update(note!.id, { body: 'x' }, ctx(f.firm.id, u)))).toBeUndefined();
      expect(await asUser(u.id, () => caseNotesService.delete(note!.id, ctx(f.firm.id, u)))).toBe(false);
    }
  });

  it('the database refuses a shared note with no case', async () => {
    const f = await seedAccessFirm('check');
    await expect(getIntegrationSql()`
      insert into case_notes (firm_id, case_id, author_user_id, visibility, source, body)
      values (${f.firm.id}::uuid, null, ${f.advA.id}::uuid, 'shared', 'typed', 'x')`).rejects.toThrow();
  });

  it('adding a note to a case shows it on that case; taking it off makes it private again', async () => {
    const f = await seedAccessFirm('move');
    const kase = await newCase(f, 'Move Ramesh v Suresh', f.advA);
    const c = ctx(f.firm.id, f.advA);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ title: 'Court 3', body: 'Next date 14 Jan' }, c));
    const moved = await asUser(f.advA.id, () => caseNotesService.update(note!.id, { caseId: kase.id, visibility: 'shared' }, c));
    expect(moved!.caseId).toBe(kase.id);
    expect(moved!.visibility).toBe('shared');
    expect((await asUser(f.advB.id, () => caseNotesService.list(kase.id, ctx(f.firm.id, f.advB)))).map((n) => n.id)).toContain(note!.id);
    const onCase = await asUser(f.advA.id, () => caseNotesService.mine(c, { filter: 'on-case' }));
    expect(onCase.find((n) => n.id === note!.id)?.caseTitle).toBe('Move Ramesh v Suresh');
    expect((await asUser(f.advA.id, () => caseNotesService.mine(c, { filter: 'loose' }))).map((n) => n.id)).not.toContain(note!.id);

    const off = await asUser(f.advA.id, () => caseNotesService.update(note!.id, { caseId: null, visibility: 'shared' }, c));
    expect(off!.caseId).toBeNull();
    expect(off!.visibility).toBe('private');
    expect((await asUser(f.advB.id, () => caseNotesService.list(kase.id, ctx(f.firm.id, f.advB)))).map((n) => n.id)).not.toContain(note!.id);
  });

  it('a note added to a case with no visibility given becomes shared, like a new case note', async () => {
    const f = await seedAccessFirm('default');
    const kase = await newCase(f, 'Default v X', f.advA);
    const c = ctx(f.firm.id, f.advA);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'b' }, c));
    const moved = await asUser(f.advA.id, () => caseNotesService.update(note!.id, { caseId: kase.id }, c));
    expect(moved!.visibility).toBe('shared');
    // Editing the text later keeps the case and the visibility.
    const edited = await asUser(f.advA.id, () => caseNotesService.update(note!.id, { body: 'b2' }, c));
    expect(edited!.caseId).toBe(kase.id);
    expect(edited!.visibility).toBe('shared');
    expect(edited!.body).toBe('b2');
  });

  it('a note cannot be added to a case the author cannot see, or another firm\'s case', async () => {
    const f = await seedAccessFirm('hidden');
    const other = await seedAccessFirm('other');
    const secret = await newCase(f, 'Hidden Secret v State', f.advB);
    await setOwnCasesOnly(f.firm.id);
    await setPrivate(secret.id);
    const foreign = await newCase(other, 'Foreign v Y', other.advA);
    const c = ctx(f.firm.id, f.advA);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'b' }, c));
    for (const target of [secret.id, foreign.id]) {
      expect(await asUser(f.advA.id, () => caseNotesService.update(note!.id, { caseId: target }, c))).toBeUndefined();
      expect(await asUser(f.advA.id, () => caseNotesService.createTyped({ caseId: target, body: 'b' }, c))).toBeUndefined();
    }
    const still = await asUser(f.advA.id, () => caseNotesService.get(note!.id, c));
    expect(still!.caseId).toBeNull();
    // Once added to the case, it can be moved there.
    await addToCase(secret.id, f.advA.id);
    expect((await asUser(f.advA.id, () => caseNotesService.update(note!.id, { caseId: secret.id }, c)))!.caseId).toBe(secret.id);
  });

  it('My notes leaves out notes on a case the author can no longer see', async () => {
    const f = await seedAccessFirm('lost');
    const kase = await newCase(f, 'Lost v Z', f.advB);
    await addToCase(kase.id, f.advA.id);
    const c = ctx(f.firm.id, f.advA);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ caseId: kase.id, body: 'on case' }, c));
    expect((await asUser(f.advA.id, () => caseNotesService.mine(c))).map((n) => n.id)).toContain(note!.id);
    await getIntegrationSql()`delete from case_assignments where case_id = ${kase.id}::uuid and user_id = ${f.advA.id}::uuid`;
    await setOwnCasesOnly(f.firm.id);
    await setPrivate(kase.id);
    expect((await asUser(f.advA.id, () => caseNotesService.mine(c))).map((n) => n.id)).not.toContain(note!.id);
  });

  it('search finds words in the title, the text and the case name; % and _ are plain characters', async () => {
    const f = await seedAccessFirm('search');
    const kase = await newCase(f, 'Search Kumar v Bank', f.advA);
    const c = ctx(f.firm.id, f.advA);
    const a = await asUser(f.advA.id, () => caseNotesService.createTyped({ title: 'Witness list', body: 'three names' }, c));
    const b = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'interest at 18% p.a.' }, c));
    const d = await asUser(f.advA.id, () => caseNotesService.createTyped({ caseId: kase.id, body: 'hearing' }, c));
    const ids = async (q: string) => (await asUser(f.advA.id, () => caseNotesService.mine(c, { q }))).map((n) => n.id);
    expect(await ids('witness')).toEqual([a!.id]);
    expect(await ids('18%')).toEqual([b!.id]);
    expect(await ids('kumar')).toEqual([d!.id]);
    expect(await ids('%')).toEqual([b!.id]);
    expect(await ids('_')).toEqual([]);
  });

  it('an upload must use the author\'s own folder', async () => {
    const f = await seedAccessFirm('upload');
    const c = ctx(f.firm.id, f.advA);
    const base = { fileName: 'n.txt', fileMime: 'text/plain', fileSize: 3 };
    // Another person's folder (or another firm's) is refused before anything is read.
    expect(await asUser(f.advA.id, () => caseNotesService.finalizeUpload({ ...base, storageKey: `${noteKeyPrefix(f.firm.id, null, f.advB.id)}x_n.txt` }, c))).toBeUndefined();
    expect(await asUser(f.advA.id, () => caseNotesService.finalizeUpload({ ...base, storageKey: 'case-notes/other-firm/x_n.txt' }, c))).toBeUndefined();
    // Their own folder works (the file is missing here, so the text can't be read).
    const ok = await asUser(f.advA.id, () => caseNotesService.finalizeUpload({ ...base, storageKey: `${noteKeyPrefix(f.firm.id, null, f.advA.id)}x_n.txt` }, c));
    expect(ok?.caseId).toBeNull();
    expect(ok?.visibility).toBe('private');
  });
});

describe('my notes: review fixes', () => {
  it('a file already behind a note cannot be claimed by a second note', async () => {
    const f = await seedAccessFirm('reuse');
    const kase = await newCase(f, 'Reuse v X', f.advA);
    await addToCase(kase.id, f.advB.id);
    const key = `${noteKeyPrefix(f.firm.id, kase.id, f.advA.id)}abc_deed.pdf`;
    const base = { caseId: kase.id, fileName: 'deed.pdf', fileMime: 'application/pdf', fileSize: 10, storageKey: key };
    const first = await asUser(f.advA.id, () => caseNotesService.finalizeUpload(base, ctx(f.firm.id, f.advA)));
    expect(first).toBeDefined();
    expect(await asUser(f.advB.id, () => caseNotesService.finalizeUpload(base, ctx(f.firm.id, f.advB)))).toBeUndefined();
  });

  it('a note cannot be put on a case in the trash, and My notes does not name a trashed case', async () => {
    const f = await seedAccessFirm('trash');
    const kase = await newCase(f, 'Trash v Y', f.advA);
    const c = ctx(f.firm.id, f.advA);
    const onCase = await asUser(f.advA.id, () => caseNotesService.createTyped({ caseId: kase.id, body: 'before' }, c));
    const loose = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'loose' }, c));
    await getIntegrationSql()`update cases set deleted_at = now() where id = ${kase.id}::uuid`;
    expect(await asUser(f.advA.id, () => caseNotesService.update(loose!.id, { caseId: kase.id }, c))).toBeUndefined();
    const mine = await asUser(f.advA.id, () => caseNotesService.mine(c));
    expect(mine.map((n) => n.id)).toContain(loose!.id);
    expect(mine.map((n) => n.id)).not.toContain(onCase!.id);
  });

  it('the case timeline lists my private notes to me only', async () => {
    const f = await seedAccessFirm('timeline');
    const kase = await newCase(f, 'Timeline v Z', f.advA);
    await addToCase(kase.id, f.advB.id);
    const priv = await asUser(f.advA.id, () => caseNotesService.createTyped({ caseId: kase.id, title: 'Settlement figure', body: 'x', visibility: 'private' }, ctx(f.firm.id, f.advA)));
    const { casePipelineService } = await import('../case-pipeline.service');
    const forB = await asUser(f.advB.id, () => casePipelineService.timeline(kase.id, f.firm.id));
    const forA = await asUser(f.advA.id, () => casePipelineService.timeline(kase.id, f.firm.id));
    expect(JSON.stringify(forB)).not.toContain('Settlement figure');
    expect(JSON.stringify(forA)).toContain('Settlement figure');
    expect(priv).toBeDefined();
  });
});

describe('my notes: the person\'s own data', () => {
  it('the DPDP data export holds every note the person wrote, on a case or not', async () => {
    const f = await seedAccessFirm('dpdpnotes');
    const c = ctx(f.firm.id, f.advA);
    const loose = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'loose note for the export' }, c));
    const other = await asUser(f.advB.id, () => caseNotesService.createTyped({ body: 'someone else' }, ctx(f.firm.id, f.advB)));
    const out = await dpdpService.exportUser(f.advA.id);
    const ids = (out.notes as Array<{ id: string }>).map((n) => n.id);
    expect(ids).toContain(loose!.id);
    expect(ids).not.toContain(other!.id);
  });
});

describe('helpers', () => {
  it('likePattern escapes the LIKE wildcards', () => {
    expect(likePattern('18%')).toBe('%18\\%%');
    expect(likePattern('a_b\\c')).toBe('%a\\_b\\\\c%');
  });
  it('noteKeyPrefix', () => {
    expect(noteKeyPrefix('F', 'C', 'U')).toBe('case-notes/F/C/');
    expect(noteKeyPrefix('F', null, 'U')).toBe('case-notes/F/mine/U/');
  });
});

// Owner 2026-12-30: notes on no case written by someone who has left the firm
// stay with the firm; firm admins see them and can add them to a case.
describe('my notes: notes left behind by a former member', () => {
  const sqlNow = () => getIntegrationSql();
  const setStatus = (id: string, status: string) => sqlNow()`update users set status = ${status}::user_status where id = ${id}::uuid`;

  it('stay private while the author is active or only suspended; the firm admin sees them once the author is deactivated', async () => {
    const f = await seedAccessFirm('left');
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ title: 'Court 2', body: 'Witness list pending' }, ctx(f.firm.id, f.advA)));
    const adminSees = async () => (await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)))).map((n) => n.id);
    expect(await adminSees()).not.toContain(note!.id);
    await setStatus(f.advA.id, 'suspended');
    expect(await adminSees()).not.toContain(note!.id);
    await setStatus(f.advA.id, 'deactivated');
    const seen = await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)));
    const n = seen.find((x) => x.id === note!.id);
    expect(n?.body).toBe('Witness list pending');
    expect(n?.authorName).toContain('AdvA');
    // Back at the firm: private to them again.
    await setStatus(f.advA.id, 'active');
    expect(await adminSees()).not.toContain(note!.id);
  });

  it('a person now in another firm counts as gone; another firm\'s admin never sees them', async () => {
    const f = await seedAccessFirm('moved');
    const other = await seedAccessFirm('moved-other');
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'moved away' }, ctx(f.firm.id, f.advA)));
    await sqlNow()`update users set firm_id = ${other.firm.id}::uuid where id = ${f.advA.id}::uuid`;
    expect((await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)))).map((n) => n.id)).toContain(note!.id);
    expect((await asUser(other.admin.id, () => caseNotesService.leftBehind(ctx(other.firm.id, other.admin)))).map((n) => n.id)).not.toContain(note!.id);
  });

  it('the admin adds one to a case: it becomes a shared note there, the author stays', async () => {
    const f = await seedAccessFirm('assign');
    const kase = await newCase(f, 'Assign v State', f.admin);
    await addToCase(kase.id, f.advB.id);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'Draft cross questions' }, ctx(f.firm.id, f.advA)));
    await setStatus(f.advA.id, 'deactivated');
    const moved = await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(note!.id, kase.id, ctx(f.firm.id, f.admin)));
    expect(moved?.caseId).toBe(kase.id);
    expect(moved?.visibility).toBe('shared');
    expect(moved?.authorId).toBe(f.advA.id);
    expect((await asUser(f.advB.id, () => caseNotesService.list(kase.id, ctx(f.firm.id, f.advB)))).map((n) => n.id)).toContain(note!.id);
    expect((await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)))).map((n) => n.id)).not.toContain(note!.id);
    // Already on a case: cannot be moved again this way.
    const k2 = await newCase(f, 'Second v State', f.admin);
    expect(await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(note!.id, k2.id, ctx(f.firm.id, f.admin)))).toBeUndefined();
  });

  it('refused: an active member\'s note, another firm\'s case or note, a case the admin cannot see, a trashed case', async () => {
    const f = await seedAccessFirm('refuse');
    const other = await seedAccessFirm('refuse-other');
    const kase = await newCase(f, 'Mine v State', f.admin);
    const foreignCase = await newCase(other, 'Foreign v State', other.admin);
    const activeNote = await asUser(f.advB.id, () => caseNotesService.createTyped({ body: 'still here' }, ctx(f.firm.id, f.advB)));
    expect(await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(activeNote!.id, kase.id, ctx(f.firm.id, f.admin)))).toBeUndefined();

    const gone = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'gone' }, ctx(f.firm.id, f.advA)));
    await setStatus(f.advA.id, 'deactivated');
    expect(await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(gone!.id, foreignCase.id, ctx(f.firm.id, f.admin)))).toBeUndefined();
    expect(await asUser(other.admin.id, () => caseNotesService.assignLeftBehind(gone!.id, foreignCase.id, ctx(other.firm.id, other.admin)))).toBeUndefined();

    const secret = await newCase(f, 'Secret v State', f.advB);
    await setOwnCasesOnly(f.firm.id);
    await setPrivate(secret.id);
    expect(await asUser(f.admin2.id, () => caseNotesService.assignLeftBehind(gone!.id, secret.id, ctx(f.firm.id, f.admin2)))).toBeUndefined();

    const trashed = await newCase(f, 'Trashed v State', f.admin);
    await sqlNow()`update cases set deleted_at = now() where id = ${trashed.id}::uuid`;
    expect(await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(gone!.id, trashed.id, ctx(f.firm.id, f.admin)))).toBeUndefined();

    const still = (await sqlNow()<Array<{ case_id: string | null; visibility: string }>>`select case_id, visibility from case_notes where id = ${gone!.id}::uuid`)[0];
    expect(still).toEqual({ case_id: null, visibility: 'private' });
  });

  it('the routes are for firm admins only', async () => {
    const { startApp } = await import('../../__tests__/access-harness');
    const { caseNotesRouter } = await import('../../routes/case-notes.routes');
    const f = await seedAccessFirm('route');
    const kase = await newCase(f, 'Route v State', f.admin);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'route note' }, ctx(f.firm.id, f.advA)));
    await setStatus(f.advA.id, 'deactivated');
    const app = await startApp([['/case-notes', caseNotesRouter]]);
    try {
      expect((await app.call(f.advB, 'GET', '/case-notes/left-behind')).status).toBe(403);
      expect((await app.call(f.advB, 'POST', `/case-notes/${note!.id}/assign`, { caseId: kase.id })).status).toBe(403);
      const list = await app.call(f.admin, 'GET', '/case-notes/left-behind');
      expect(list.status).toBe(200);
      expect((list.json.items as Array<{ id: string }>).map((n) => n.id)).toContain(note!.id);
      expect((await app.call(f.admin, 'POST', `/case-notes/${note!.id}/assign`, { caseId: 'not-a-uuid' })).status).toBe(400);
      const ok = await app.call(f.admin, 'POST', `/case-notes/${note!.id}/assign`, { caseId: kase.id });
      expect(ok.status).toBe(200);
      expect(ok.json.caseId).toBe(kase.id);
      expect((await app.call(f.admin, 'POST', `/case-notes/${note!.id}/assign`, { caseId: kase.id })).status).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('deleting the account of a member of a firm with others keeps the notes: it is refused (suspend instead)', async () => {
    const { adminService } = await import('../admin.service');
    const f = await seedAccessFirm('delete');
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'keep me' }, ctx(f.firm.id, f.advA)));
    await expect(adminService.deleteUser(f.advA.id, { id: f.admin.id, email: f.admin.email })).rejects.toMatchObject({ status: 422, message: expect.stringContaining('Deactivate it instead') });
    expect((await sqlNow()`select 1 from case_notes where id = ${note!.id}::uuid`).length).toBe(1);
    // A member with no notes is still deleted as before.
    await adminService.deleteUser(f.advB.id, { id: f.admin.id, email: f.admin.email });
    expect((await sqlNow()`select 1 from users where id = ${f.advB.id}::uuid`).length).toBe(0);
  });
});

describe('my notes: left-behind review fixes', () => {
  const sqlNow = () => getIntegrationSql();

  it('a person whose account erasure is pending (DPDP) has not handed their notes over', async () => {
    const f = await seedAccessFirm('erase');
    const kase = await newCase(f, 'Erase v State', f.admin);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'private thought' }, ctx(f.firm.id, f.advA)));
    await dpdpService.requestDeletion(f.advA.id, {}, { id: f.advA.id, email: f.advA.email });
    const st = (await sqlNow()<Array<{ status: string }>>`select status from users where id = ${f.advA.id}::uuid`)[0];
    expect(st?.status).toBe('deactivated');
    expect((await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)))).map((n) => n.id)).not.toContain(note!.id);
    expect(await asUser(f.admin.id, () => caseNotesService.assignLeftBehind(note!.id, kase.id, ctx(f.firm.id, f.admin)))).toBeUndefined();
  });

  it('deleting a sole member keeps the notes they left in an earlier firm (refused: suspend instead)', async () => {
    const { adminService } = await import('../admin.service');
    const { seedFirm } = await import('../../__tests__/integration-fixtures');
    const f = await seedAccessFirm('earlier');
    const old = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'left in the first firm' }, ctx(f.firm.id, f.advA)));
    const solo = await seedFirm(`Solo ${Date.now()}`, 'Solo');
    await sqlNow()`update users set firm_id = ${solo.id}::uuid where id = ${f.advA.id}::uuid`;
    await expect(adminService.deleteUser(f.advA.id, { id: f.admin.id, email: f.admin.email })).rejects.toMatchObject({ status: 422 });
    expect((await sqlNow()`select 1 from case_notes where id = ${old!.id}::uuid`).length).toBe(1);
    expect((await asUser(f.admin.id, () => caseNotesService.leftBehind(ctx(f.firm.id, f.admin)))).map((n) => n.id)).toContain(old!.id);
  });

  it('the audit row for adding a note to a case names the case, not the note text', async () => {
    const { startApp } = await import('../../__tests__/access-harness');
    const { caseNotesRouter } = await import('../../routes/case-notes.routes');
    const f = await seedAccessFirm('audit');
    const kase = await newCase(f, 'Audit v State', f.admin);
    const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'very private words' }, ctx(f.firm.id, f.advA)));
    await sqlNow()`update users set status = 'deactivated' where id = ${f.advA.id}::uuid`;
    const app = await startApp([['/case-notes', caseNotesRouter]]);
    try {
      expect((await app.call(f.admin, 'POST', `/case-notes/${note!.id}/assign`, { caseId: kase.id })).status).toBe(200);
    } finally {
      await app.close();
    }
    let rows: Array<{ payload: unknown }> = [];
    for (let i = 0; i < 20 && rows.length === 0; i++) {
      rows = await sqlNow()<Array<{ payload: unknown }>>`select payload from audit_log where action = 'matter.notes.assign_left_behind' and target_id::text = ${note!.id}`;
      if (!rows.length) await new Promise((r) => setTimeout(r, 100));
    }
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0]!.payload)).toContain(kase.id);
    expect(JSON.stringify(rows[0]!.payload)).not.toContain('very private words');
  });
});

describe('my notes: left-behind review round 2', () => {
  const sqlNow = () => getIntegrationSql();

  it('loose notes in an earlier firm nobody is in any more go with the account; the delete goes ahead', async () => {
    const { adminService } = await import('../admin.service');
    const { seedFirm, seedUser } = await import('../../__tests__/integration-fixtures');
    const first = await seedFirm(`Empty ${Date.now()}`, 'Solo');
    const u = await seedUser(first.id, { role: 'Firm Admin', systemRole: 'Firm Admin', name: 'Mover' });
    const old = await asUser(u.id, () => caseNotesService.createTyped({ body: 'in the empty firm' }, ctx(first.id, u)));
    const f = await seedAccessFirm('joined');
    await sqlNow()`update users set firm_id = ${f.firm.id}::uuid where id = ${u.id}::uuid`;
    await adminService.deleteUser(u.id, { id: f.admin.id, email: f.admin.email });
    expect((await sqlNow()`select 1 from users where id = ${u.id}::uuid`).length).toBe(0);
    expect((await sqlNow()`select 1 from case_notes where id = ${old!.id}::uuid`).length).toBe(0);
  });

  it('a firm admin being shown these notes is in the audit log (which notes, not the text); an empty list writes nothing', async () => {
    const { startApp } = await import('../../__tests__/access-harness');
    const { caseNotesRouter } = await import('../../routes/case-notes.routes');
    const f = await seedAccessFirm('viewaudit');
    const app = await startApp([['/case-notes', caseNotesRouter]]);
    const rows = () => sqlNow()<Array<{ payload: unknown }>>`select payload from audit_log where action = 'matter.notes.view_left_behind' and actor_user_id = ${f.admin.id}::uuid`;
    try {
      expect((await app.call(f.admin, 'GET', '/case-notes/left-behind')).json.items).toEqual([]);
      await new Promise((r) => setTimeout(r, 300));
      expect(await rows()).toHaveLength(0);
      const note = await asUser(f.advA.id, () => caseNotesService.createTyped({ body: 'secret words here' }, ctx(f.firm.id, f.advA)));
      await sqlNow()`update users set status = 'deactivated' where id = ${f.advA.id}::uuid`;
      expect((await app.call(f.admin, 'GET', '/case-notes/left-behind')).json.items).toHaveLength(1);
      let got: Array<{ payload: unknown }> = [];
      for (let i = 0; i < 20 && got.length === 0; i++) { got = await rows(); if (!got.length) await new Promise((r) => setTimeout(r, 100)); }
      expect(got).toHaveLength(1);
      expect(JSON.stringify(got[0]!.payload)).toContain(note!.id);
      expect(JSON.stringify(got[0]!.payload)).not.toContain('secret words here');
    } finally {
      await app.close();
    }
  });
});

describe('my notes: one file, one note (0174)', () => {
  it('the database refuses a second note with the same file', async () => {
    const f = await seedAccessFirm('uniq');
    const key = `${noteKeyPrefix(f.firm.id, null, f.advA.id)}same.pdf`;
    const ins = () => getIntegrationSql()`
      insert into case_notes (firm_id, case_id, author_user_id, visibility, source, body, storage_key, file_name, file_mime, file_size, extraction_status)
      values (${f.firm.id}::uuid, null, ${f.advA.id}::uuid, 'private', 'uploaded', '', ${key}, 'same.pdf', 'application/pdf', 10, 'failed')`;
    await ins();
    await expect(ins()).rejects.toMatchObject({ code: '23505' });
  });

  it('two saves of the same file at the same moment: one note, the other refused (no error)', async () => {
    const f = await seedAccessFirm('race');
    const c = ctx(f.firm.id, f.advA);
    const key = `${noteKeyPrefix(f.firm.id, null, f.advA.id)}race.pdf`;
    const input = { fileName: 'race.pdf', fileMime: 'application/pdf', fileSize: 10, storageKey: key };
    const results = await asUser(f.advA.id, () => Promise.all([caseNotesService.finalizeUpload(input, c), caseNotesService.finalizeUpload(input, c)]));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await getIntegrationSql()`select 1 from case_notes where storage_key = ${key}`).length).toBe(1);
  });
});
