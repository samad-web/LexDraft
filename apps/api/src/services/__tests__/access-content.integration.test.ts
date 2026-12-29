/**
 * Case visibility (migration 0144) on case content: documents, drafts, case
 * notes, Matter Intelligence + matter chat, secure share links and physical
 * documents. A hidden case's content is left out of lists and answers 404
 * by id; with both controls off everything is visible exactly as before.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { documentsRouter } from '../../routes/documents.routes';
import { shareLinksRouter } from '../../routes/share-links.routes';
import { caseNotesService } from '../case-notes.service';
import { documentsService } from '../documents.service';
import { draftsService } from '../drafts.service';
import { matterChatService } from '../matter-chat.service';
import { matterIntelService } from '../matter-intel.service';
import { physicalDocumentsService } from '../physical-documents.service';
import { shareLinksService } from '../share-links.service';
import { getIntegrationSql } from '../../__tests__/integration-db';
import {
  addToCase, asUser, newCase, seedAccessFirm, setOwnCasesOnly, setPrivate, startApp, tokenFor,
  type AccessFirm, type TestApp,
} from '../../__tests__/access-harness';
import type { SeededUser } from '../../__tests__/integration-fixtures';

let app: TestApp;
beforeAll(async () => {
  app = await startApp([['/documents', documentsRouter], ['/share-links', shareLinksRouter]]);
});
afterAll(() => app.close());

const doc = (name: string, caseId: string) => ({ name, type: 'Notice', updated: 'just now', case: '', caseId });

/** A firm with a case led by advA ("secret") and one led by advB ("open"),
 *  each with a document, plus a document that names the secret case only by
 *  its title. Made with no viewer (as a job would), so nothing is filtered. */
async function setup(label: string) {
  const f = await seedAccessFirm(label);
  const secret = await newCase(f, `${label} Secret v State`, f.advA);
  const open = await newCase(f, `${label} Open v X`, f.advB);
  const docSecret = await documentsService.create(doc('Secret notice', secret.id), f.firm.id);
  const docOpen = await documentsService.create(doc('Open notice', open.id), f.firm.id);
  const [byLabel] = await getIntegrationSql()<Array<{ id: string }>>`
    insert into documents (firm_id, case_label, name, type, updated_label)
    values (${f.firm.id}::uuid, ${secret.title}, 'Label-only notice', 'Notice', 'just now')
    returning id`;
  return { f, secret, open, docSecret: docSecret.id!, docOpen: docOpen.id!, docLabel: byLabel!.id };
}

async function docIds(f: AccessFirm, u: SeededUser): Promise<string[]> {
  return (await asUser(u.id, () => documentsService.list(f.firm.id))).map((d) => d.id!);
}

describe('documents', () => {
  it('both controls off: every member sees every document, as before', async () => {
    const s = await setup('DocDefault');
    for (const u of [s.f.admin, s.f.admin2, s.f.advA, s.f.advB]) {
      const ids = await docIds(s.f, u);
      expect(ids).toEqual(expect.arrayContaining([s.docSecret, s.docOpen, s.docLabel]));
      expect((await app.call(u, 'GET', `/documents/${s.docSecret}`)).status).toBe(200);
    }
    expect((await documentsService.list(s.f.firm.id)).length).toBe(3);
  });

  it('a private case: its documents are hidden from others (list, by id, edit, delete) and seen by people on it', async () => {
    const s = await setup('DocPrivate');
    await setPrivate(s.secret.id);

    for (const u of [s.f.advA]) {
      expect(await docIds(s.f, u)).toEqual(expect.arrayContaining([s.docSecret, s.docOpen, s.docLabel]));
      expect((await app.call(u, 'GET', `/documents/${s.docSecret}`)).status).toBe(200);
    }
    for (const u of [s.f.advB, s.f.admin2, s.f.admin]) {
      const ids = await docIds(s.f, u);
      expect(ids).toContain(s.docOpen);
      expect(ids).not.toContain(s.docSecret);
      expect(ids).not.toContain(s.docLabel);
      for (const id of [s.docSecret, s.docLabel]) {
        expect((await app.call(u, 'GET', `/documents/${id}`)).status).toBe(404);
        expect((await app.call(u, 'GET', `/documents/${id}/download-url`)).status).toBe(404);
        expect((await app.call(u, 'PATCH', `/documents/${id}`, { name: 'Hacked' })).status).toBe(404);
        expect((await app.call(u, 'DELETE', `/documents/${id}`)).status).toBe(404);
      }
      // Filing a new document under the hidden case: 404.
      const made = await app.call(u, 'POST', '/documents', { ...doc('Sneaky', s.secret.id), case: s.secret.title });
      expect(made.status).toBe(404);
      // Moving a visible document onto it: 404, and nothing changes.
      expect((await app.call(u, 'PATCH', `/documents/${s.docOpen}`, { caseId: s.secret.id })).status).toBe(404);
    }
    const still = await asUser(s.f.advA.id, () => documentsService.get(s.docSecret, s.f.firm.id));
    expect(still?.name).toBe('Secret notice');

    // Put on the case: advB sees it.
    await addToCase(s.secret.id, s.f.advB.id);
    expect(await docIds(s.f, s.f.advB)).toEqual(expect.arrayContaining([s.docSecret, s.docLabel]));

    // The Bin hides it too.
    expect(await asUser(s.f.advA.id, () => documentsService.remove(s.docSecret, s.f.firm.id))).toBe(true);
    const bin = async (u: SeededUser) => (await asUser(u.id, () => documentsService.listBin(s.f.firm.id))).map((d) => d.id);
    expect(await bin(s.f.advA)).toContain(s.docSecret);
    expect(await bin(s.f.admin2)).not.toContain(s.docSecret);
    expect(await asUser(s.f.admin2.id, () => documentsService.restore(s.docSecret, s.f.firm.id))).toBe(false);
    expect(await asUser(s.f.admin2.id, () => documentsService.purge(s.docSecret, s.f.firm.id))).toBe(false);
  });

  it('"own cases only": advocates see their own cases\' documents; admins see all non-private', async () => {
    const s = await setup('DocOwn');
    await setOwnCasesOnly(s.f.firm.id);
    const b = await docIds(s.f, s.f.advB);
    expect(b).toContain(s.docOpen);
    expect(b).not.toContain(s.docSecret);
    expect(b).not.toContain(s.docLabel);
    const a = await docIds(s.f, s.f.advA);
    expect(a).toEqual(expect.arrayContaining([s.docSecret, s.docLabel]));
    expect(a).not.toContain(s.docOpen);
    expect((await app.call(s.f.advA, 'GET', `/documents/${s.docOpen}`)).status).toBe(404);
    for (const u of [s.f.admin, s.f.admin2]) {
      expect(await docIds(s.f, u)).toEqual(expect.arrayContaining([s.docSecret, s.docOpen, s.docLabel]));
    }
  });
});

describe('drafts', () => {
  it("an author's own draft filed under a hidden case stays visible to them", async () => {
    const s = await setup('Drafts');
    const draft = await draftsService.create({
      docType: 'Legal Notice', language: 'EN', tone: 'Professional', fields: {},
      editedHtml: '<p>x</p>', bodyText: 'x', matter: s.secret.title,
    }, { userId: s.f.advB.id });
    await setPrivate(s.secret.id);
    expect((await draftsService.list({ userId: s.f.advB.id })).map((d) => d.id)).toContain(draft.id);
    const list = await app.call(s.f.advB, 'GET', '/documents');
    expect(list.status).toBe(200);
    const ids = list.json.items.map((d: { id: string }) => d.id);
    expect(ids).toContain(draft.id);
    expect(ids).not.toContain(s.docSecret);
  });
});

describe('case notes', () => {
  it('notes on a hidden case are not listed, not readable by id, and none can be added', async () => {
    const s = await setup('Notes');
    const ctx = (u: SeededUser) => ({ firmId: s.f.firm.id, viewerUserId: u.id });
    const note = await asUser(s.f.advA.id, () => caseNotesService.createTyped({ caseId: s.secret.id, body: 'Shared strategy', visibility: 'shared' }, ctx(s.f.advA)));
    expect(note).toBeDefined();
    // Default: a shared note is seen by everyone.
    expect((await asUser(s.f.advB.id, () => caseNotesService.list(s.secret.id, ctx(s.f.advB)))).map((n) => n.id)).toContain(note!.id);

    await setPrivate(s.secret.id);
    for (const u of [s.f.advB, s.f.admin2]) {
      expect(await asUser(u.id, () => caseNotesService.list(s.secret.id, ctx(u)))).toEqual([]);
      expect(await asUser(u.id, () => caseNotesService.get(note!.id, ctx(u)))).toBeUndefined();
      expect(await asUser(u.id, () => caseNotesService.getByIds([note!.id], s.secret.id, ctx(u)))).toEqual([]);
      expect(await asUser(u.id, () => caseNotesService.createTyped({ caseId: s.secret.id, body: 'x' }, ctx(u)))).toBeUndefined();
    }
    expect((await asUser(s.f.advA.id, () => caseNotesService.list(s.secret.id, ctx(s.f.advA)))).map((n) => n.id)).toContain(note!.id);
  });
});

describe('Matter Intelligence and matter chat', () => {
  it('a hidden case shows no matter documents or chat threads, and no thread can be started on it', async () => {
    const s = await setup('Intel');
    const [md] = await getIntegrationSql()<Array<{ id: string }>>`
      insert into matter_documents (firm_id, case_id, ingested_by, source_type, file_name)
      values (${s.f.firm.id}::uuid, ${s.secret.id}::uuid, ${s.f.advA.id}::uuid, 'upload', 'brief.pdf')
      returning id`;
    const thread = await asUser(s.f.advB.id, () => matterChatService.createThread({ firmId: s.f.firm.id, caseId: s.secret.id, userId: s.f.advB.id }));
    const docsAs = (u: SeededUser) => asUser(u.id, () => matterIntelService.listMatterDocuments({ firmId: s.f.firm.id, caseId: s.secret.id }));

    // Default: visible.
    expect((await docsAs(s.f.advB)).map((d) => d.id)).toEqual([md!.id]);
    expect((await asUser(s.f.advB.id, () => matterChatService.listThreads({ firmId: s.f.firm.id, caseId: s.secret.id, userId: s.f.advB.id }))).map((t) => t.id)).toEqual([thread.id]);

    await setPrivate(s.secret.id);
    for (const u of [s.f.advB, s.f.admin2]) {
      expect(await docsAs(u)).toEqual([]);
      expect(await asUser(u.id, () => matterIntelService.getMatterDocument({ firmId: s.f.firm.id, id: md!.id }))).toBeNull();
      expect(await asUser(u.id, () => matterIntelService.getTimeline({ firmId: s.f.firm.id, caseId: s.secret.id }))).toEqual([]);
      await expect(asUser(u.id, () => matterChatService.createThread({ firmId: s.f.firm.id, caseId: s.secret.id, userId: u.id })))
        .rejects.toMatchObject({ status: 404 });
    }
    expect(await asUser(s.f.advB.id, () => matterChatService.listThreads({ firmId: s.f.firm.id, caseId: s.secret.id, userId: s.f.advB.id }))).toEqual([]);
    expect(await asUser(s.f.advB.id, () => matterChatService.listMessages({ firmId: s.f.firm.id, threadId: thread.id, userId: s.f.advB.id }))).toEqual([]);
    // The lead still sees the matter documents.
    expect((await docsAs(s.f.advA)).map((d) => d.id)).toEqual([md!.id]);
  });
});

describe('secure share links', () => {
  async function shareDoc(u: SeededUser, documentId: string) {
    const res = await fetch(`${app.base}/share-links`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(u)}`, 'content-type': 'text/plain',
        'x-share-name': 'notice.txt', 'x-share-days': '7', 'x-share-document': documentId,
      },
      body: 'hello',
    });
    return res.status;
  }

  it('no link can be made from a hidden document; links made from one are not listed', async () => {
    const s = await setup('Share');
    const sql = getIntegrationSql();
    const insertLink = async (name: string, documentId: string | null) => {
      const [r] = await sql<Array<{ id: string }>>`
        insert into share_links (firm_id, created_by, token_hash, file_name, content_type, file_size, expires_at, document_id)
        values (${s.f.firm.id}::uuid, ${s.f.advA.id}::uuid, ${`hash-${name}-${Date.now()}-${Math.random()}`}, ${name},
                'text/plain', 5, now() + interval '7 days', ${documentId}::uuid)
        returning id`;
      return r!.id;
    };
    const fromSecret = await insertLink('secret.txt', s.docSecret);
    const loose = await insertLink('loose.txt', null);
    const linksAs = async (u: SeededUser) => (await asUser(u.id, () => shareLinksService.list(s.f.firm.id))).map((l) => l.id);

    expect(await linksAs(s.f.advB)).toEqual(expect.arrayContaining([fromSecret, loose]));

    await setPrivate(s.secret.id);
    expect(await shareDoc(s.f.advB, s.docSecret)).toBe(404);
    expect(await shareDoc(s.f.admin2, s.docSecret)).toBe(404);
    expect(await shareDoc(s.f.advB, s.docOpen)).not.toBe(404);
    for (const u of [s.f.advB, s.f.admin2]) {
      const ids = await linksAs(u);
      expect(ids).toContain(loose);
      expect(ids).not.toContain(fromSecret);
      expect(await asUser(u.id, () => shareLinksService.revoke(fromSecret, s.f.firm.id))).toBe(false);
    }
    expect(await linksAs(s.f.advA)).toEqual(expect.arrayContaining([fromSecret, loose]));
  });
});

describe('physical documents', () => {
  it('a hidden case\'s physical files are not listed, read, changed or archived; none can be added to it', async () => {
    const s = await setup('Physical');
    const file = await physicalDocumentsService.create({ caseId: s.secret.id, fileNo: `PF-${Date.now()}`, title: 'Original deed', location: 'Rack 3' }, s.f.firm.id);
    const listAs = async (u: SeededUser) => (await asUser(u.id, () => physicalDocumentsService.list({ firmId: s.f.firm.id }))).map((p) => p.id);
    expect(await listAs(s.f.advB)).toContain(file.id);

    await setPrivate(s.secret.id);
    for (const u of [s.f.advB, s.f.admin2]) {
      expect(await listAs(u)).not.toContain(file.id);
      expect(await asUser(u.id, () => physicalDocumentsService.get(file.id, s.f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => physicalDocumentsService.update(file.id, { location: 'Gone' }, s.f.firm.id))).toBeUndefined();
      expect(await asUser(u.id, () => physicalDocumentsService.remove(file.id, s.f.firm.id))).toBe(false);
      await expect(asUser(u.id, () => physicalDocumentsService.create({ caseId: s.secret.id, fileNo: `PX-${u.id}`, title: 'x', location: 'y' }, s.f.firm.id)))
        .rejects.toMatchObject({ status: 404 });
    }
    expect(await listAs(s.f.advA)).toContain(file.id);
    expect((await asUser(s.f.advA.id, () => physicalDocumentsService.get(file.id, s.f.firm.id)))?.location).toBe('Rack 3');
  });
});
