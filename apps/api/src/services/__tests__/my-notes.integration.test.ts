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
