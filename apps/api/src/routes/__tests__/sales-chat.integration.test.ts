/**
 * /api/sales/chat against real Postgres (build-docs/features/sales-team.md,
 * Phase 2, migration 0172). The gate (requireAuth + requireSalesAccess) has its
 * own tests; here a stub sets the caller. Covered: private chats stay private
 * (404 for everyone else, managers too), the deal link per viewer, unread and
 * read, pages, body limits, the send limit, push for direct messages only
 * (one a minute) and a removed person's old messages.
 */
import { vi } from 'vitest';

vi.hoisted(() => { Object.assign(process.env, { WEB_PUBLIC_BASE_URL: 'https://difai.example' }); });
const pushes = vi.hoisted(() => [] as Array<{ userId: string; title: string; body?: string; url?: string }>);
vi.mock('../../services/whatsapp.service', () => ({
  WindowClosedError: class extends Error {},
  whatsappService: {
    sendOtp: async () => null,
    sendTemplate: async () => undefined,
    sendSales: async () => ({ id: 'wasi-1', wamid: `wamid.${Math.random()}` }),
    listTemplates: async () => [],
    setConsent: async () => undefined,
  },
}));
vi.mock('../../services/email.service', () => ({ emailService: { send: async () => true } }));
vi.mock('../../services/push.service', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../services/push.service')>();
  return {
    ...real,
    pushService: {
      ...real.pushService,
      sendToUser: async (userId: string, msg: { title: string; body?: string; url?: string }) => { pushes.push({ userId, ...msg }); return 1; },
    },
  };
});

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { SalesChatMessage, SalesChatPage, SalesChatThread } from '@lexdraft/types';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { errorHandler } from '../../middleware/error';
import { salesRouter } from '../sales.routes';
import { resetChatLimits } from '../../services/sales-team/chat';
import { salesRealtime } from '../../services/sales-team/realtime';

const sql = () => getIntegrationSql();
type Role = 'rep' | 'manager' | 'owner';
const roles = new Map<string, Role>();

let server: Server;
let base = '';
let owner: string, manager: string, repA: string, repB: string, repC: string;

async function staff(name: string, role: 'rep' | 'manager'): Promise<string> {
  const email = `${name.toLowerCase().replace(/\W+/g, '.')}.${crypto.randomBytes(2).toString('hex')}@sales.test`;
  const [u] = await sql()<{ id: string }[]>`
    insert into users (firm_id, name, email, role, is_superadmin, sales_role, password_hash)
    values (null, ${name}, ${email}, 'Sales', false, ${role}, 'x') returning id`;
  await sql()`insert into sales_staff (user_id, available, password_set_at) values (${u!.id}::uuid, true, now())`;
  roles.set(u!.id, role);
  return u!.id;
}

let n = 0;
async function leadOf(userId: string | null): Promise<{ id: string; name: string }> {
  const row = {
    name: `Adv. Chat Lead ${++n}`, phone: `+9197${String(30_000_000 + n).slice(-8)}`, source: 'MANUAL', stage: 'NEW', temperature: 'COLD',
    message_opt_in: true, assigned_to_id: userId, assigned_at: new Date(), accepted_at: new Date(),
  };
  const [r] = await sql()<{ id: string; name: string }[]>`insert into crm_leads ${sql()(row as never, Object.keys(row) as never)} returning id, name`;
  return r!;
}

async function api<T = Record<string, unknown>>(as: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-as': as }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}
const threads = async (as: string) => (await api<SalesChatThread[]>(as, 'GET', '/chat/threads')).body;
const teamId = async (as: string) => (await threads(as)).find((t) => t.kind === 'team')!.id;
const direct = async (as: string, userId: string) => (await api<SalesChatThread>(as, 'POST', '/chat/direct', { userId })).body;
const post = (as: string, threadId: string, body: string, leadId?: string) =>
  api<SalesChatMessage>(as, 'POST', `/chat/threads/${threadId}/messages`, leadId ? { body, leadId } : { body });
const unread = async (as: string) => (await api<{ total: number }>(as, 'GET', '/chat/unread')).body.total;
/** Read everything everywhere, so a test starts from zero unread. */
async function readAll(as: string) {
  for (const t of await threads(as)) await api(as, 'POST', `/chat/threads/${t.id}/read`);
}

beforeAll(async () => {
  const f = await seedFirm('DifAi', 'Firm');
  owner = (await seedUser(f.id, { isSuperadmin: true, name: 'Owner' })).id;
  roles.set(owner, 'owner');
  manager = await staff('Meena Manager', 'manager');
  repA = await staff('Arun Rep', 'rep');
  repB = await staff('Bala Rep', 'rep');
  repC = await staff('Chitra Rep', 'rep');

  const app = express();
  app.use(express.json());
  // Stands in for requireAuth + requireSalesAccess.
  app.use((req, res, next) => {
    const id = String(req.header('x-as') ?? '');
    const role = roles.get(id);
    if (!role) { res.status(403).json({ code: 'sales_access_required' }); return; }
    (req as unknown as { user: unknown }).user = { id, email: `${id}@sales.test` };
    (req as unknown as { salesViewer: unknown }).salesViewer = { id, role };
    next();
  });
  app.use('/api/sales', salesRouter);
  app.use(errorHandler);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/sales`;
});
afterAll(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));
beforeEach(() => { resetChatLimits(); pushes.length = 0; });

describe('threads and access', () => {
  it('lists Team first for everyone; a direct chat is made once per pair', async () => {
    const list = await threads(repA);
    expect(list[0]).toMatchObject({ kind: 'team', title: 'Team', other: null });
    expect((await threads(owner))[0]!.id).toBe(list[0]!.id);

    const a = await direct(repA, manager);
    expect(a).toMatchObject({ kind: 'direct', title: 'Meena Manager', other: { id: manager, role: 'manager' } });
    const b = await direct(manager, repA);
    expect(b.id).toBe(a.id);
    expect(b.other).toMatchObject({ id: repA, name: 'Arun Rep', role: 'rep' });
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from sales_chat_threads where kind = 'direct'
      and ${a.id}::uuid = id`)[0]!.n).toBe(1);

    expect((await api(repA, 'POST', '/chat/direct', { userId: repA })).status).toBe(400);
    expect((await api(repA, 'POST', '/chat/direct', { userId: crypto.randomUUID() })).status).toBe(404);
    expect((await api(repA, 'POST', '/chat/direct', { userId: 'not-a-uuid' })).status).toBe(400);
  });

  it("nobody else can read or post in a direct chat: another rep, a manager and the owner all get 404", async () => {
    const t = await direct(repA, repB);
    expect((await post(repA, t.id, 'Private hello')).status).toBe(201);
    for (const who of [repC, manager, owner]) {
      expect((await api(who, 'GET', `/chat/threads/${t.id}/messages`)).status).toBe(404);
      expect((await post(who, t.id, 'Let me in')).status).toBe(404);
      expect((await api(who, 'POST', `/chat/threads/${t.id}/read`)).status).toBe(404);
      expect((await threads(who)).map((x) => x.id)).not.toContain(t.id);
    }
    const page = await api<SalesChatPage>(repB, 'GET', `/chat/threads/${t.id}/messages`);
    expect(page.status).toBe(200);
    expect(page.body.messages.map((m) => m.body)).toEqual(['Private hello']);
    expect(page.body.messages[0]).toMatchObject({ authorId: repA, authorName: 'Arun Rep', mine: false });
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from sales_chat_messages where thread_id = ${t.id}::uuid`)[0]!.n).toBe(1);
  });

  it('orders direct chats by the last message, newest first', async () => {
    const x = await direct(owner, repA);
    const y = await direct(owner, repB);
    await post(owner, x.id, 'first');
    await post(owner, y.id, 'second');
    let ids = (await threads(owner)).map((t) => t.id);
    expect(ids.indexOf(y.id)).toBeLessThan(ids.indexOf(x.id));
    await post(repA, x.id, 'third');
    const list = await threads(owner);
    ids = list.map((t) => t.id);
    expect(list[0]!.kind).toBe('team');
    expect(ids.indexOf(x.id)).toBeLessThan(ids.indexOf(y.id));
    expect(list.find((t) => t.id === x.id)!.lastMessage).toMatchObject({ body: 'third', authorName: 'Arun Rep', mine: false });
  });
});

describe('the deal link', () => {
  it("is shown only to people who can see the lead; a rep never sees another rep's lead name", async () => {
    const team = await teamId(manager);
    const bLead = await leadOf(repB);
    const r = await post(manager, team, 'How is this one going?', bLead.id);
    expect(r.status).toBe(201);
    expect(r.body.lead).toEqual({ id: bLead.id, name: bLead.name });

    const seenBy = async (who: string) => (await api<SalesChatPage>(who, 'GET', `/chat/threads/${team}/messages`)).body.messages.find((m) => m.id === r.body.id)!;
    expect((await seenBy(repB)).lead).toEqual({ id: bLead.id, name: bLead.name });
    expect((await seenBy(owner)).lead).toEqual({ id: bLead.id, name: bLead.name });
    const forA = await seenBy(repA);
    expect(forA.lead).toBeNull();
    expect(forA.body).toBe('How is this one going?');
    const raw = JSON.stringify((await api(repA, 'GET', `/chat/threads/${team}/messages`)).body);
    expect(raw).not.toContain(bLead.name);
    expect(raw).not.toContain(bLead.id);
  });

  it('refuses a lead the author cannot see (404), and saves nothing', async () => {
    const team = await teamId(repA);
    const bLead = await leadOf(repB);
    const before = (await sql()<{ n: number }[]>`select count(*)::int as n from sales_chat_messages`)[0]!.n;
    expect((await post(repA, team, 'About this', bLead.id)).status).toBe(404);
    expect((await post(repA, team, 'About this', crypto.randomUUID())).status).toBe(404);
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from sales_chat_messages`)[0]!.n).toBe(before);
    // Their own lead is fine; a manager may attach any lead.
    const aLead = await leadOf(repA);
    expect((await post(repA, team, 'About mine', aLead.id)).body.lead).toEqual({ id: aLead.id, name: aLead.name });
    expect((await post(manager, team, 'About B', bLead.id)).status).toBe(201);
  });
});

describe('unread and read', () => {
  it('counts messages from others after the last read, per thread and in total; read clears it', async () => {
    await readAll(repC);
    await readAll(manager);
    expect(await unread(repC)).toBe(0);
    const team = await teamId(repC);
    const d = await direct(manager, repC);
    await post(manager, team, 'Team note');
    await post(manager, d.id, 'One');
    await post(manager, d.id, 'Two');
    expect((await threads(repC)).find((t) => t.id === team)!.unread).toBe(1);
    await post(repC, team, 'My own message does not count');

    const list = await threads(repC);
    expect(list.find((t) => t.id === d.id)!.unread).toBe(2);
    // Writing in the team room marks it read for the writer.
    expect(list.find((t) => t.id === team)!.unread).toBe(0);
    expect(await unread(repC)).toBe(2);
    expect(list.find((t) => t.id === team)!.lastMessage).toMatchObject({ body: 'My own message does not count', mine: true });

    // The author's own counts stay at zero.
    expect((await threads(manager)).find((t) => t.id === d.id)!.unread).toBe(0);

    const r = await api(repC, 'POST', `/chat/threads/${d.id}/read`);
    expect(r.status).toBe(204);
    expect((await threads(repC)).find((t) => t.id === d.id)!.unread).toBe(0);
    expect(await unread(repC)).toBe(0);

    await post(manager, d.id, 'Three');
    expect(await unread(repC)).toBe(1);
  });
});

describe('messages', () => {
  it('pages oldest first, with nextBefore for older ones', async () => {
    const d = await direct(repA, repC);
    const rows = Array.from({ length: 7 }, (_, i) => ({
      thread_id: d.id, author_id: i % 2 ? repA : repC, body: `m${i + 1}`, created_at: new Date(Date.now() - (10 - i) * 60_000),
    }));
    await sql()`insert into sales_chat_messages ${sql()(rows as never, ['thread_id', 'author_id', 'body', 'created_at'] as never)}`;

    const p1 = await api<SalesChatPage>(repA, 'GET', `/chat/threads/${d.id}/messages?limit=3`);
    expect(p1.body.messages.map((m) => m.body)).toEqual(['m5', 'm6', 'm7']);
    expect(p1.body.nextBefore).toBeTruthy();
    expect(p1.body.messages.map((m) => m.mine)).toEqual([false, true, false]);
    const p2 = await api<SalesChatPage>(repA, 'GET', `/chat/threads/${d.id}/messages?limit=3&before=${encodeURIComponent(p1.body.nextBefore!)}`);
    expect(p2.body.messages.map((m) => m.body)).toEqual(['m2', 'm3', 'm4']);
    const p3 = await api<SalesChatPage>(repA, 'GET', `/chat/threads/${d.id}/messages?limit=3&before=${encodeURIComponent(p2.body.nextBefore!)}`);
    expect(p3.body.messages.map((m) => m.body)).toEqual(['m1']);
    expect(p3.body.nextBefore).toBeNull();

    const all = await api<SalesChatPage>(repA, 'GET', `/chat/threads/${d.id}/messages`);
    expect(all.body.messages).toHaveLength(7);
    expect(all.body.nextBefore).toBeNull();
    // More than 100 is cut to 100, not refused.
    expect((await api(repA, 'GET', `/chat/threads/${d.id}/messages?limit=500`)).status).toBe(200);
    expect((await api(repA, 'GET', `/chat/threads/${d.id}/messages?before=yesterday`)).status).toBe(400);
  });

  it('trims the body and keeps it between 1 and 4000 letters', async () => {
    const team = await teamId(repB);
    const ok = await post(repB, team, '   Hello team   ');
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ body: 'Hello team', mine: true, authorId: repB, lead: null, threadId: team });
    const empty = await post(repB, team, '    ');
    expect(empty.status).toBe(400);
    expect(empty.body).toMatchObject({ error: 'Write a message first.' });
    expect((await post(repB, team, 'x'.repeat(4000))).status).toBe(201);
    const long = await post(repB, team, 'x'.repeat(4001));
    expect(long.status).toBe(400);
    expect(String((long.body as unknown as { error: string }).error)).toContain('4000');
    expect((await api(repB, 'POST', `/chat/threads/${team}/messages`, {})).status).toBe(400);
    expect((await api(repB, 'POST', `/chat/threads/${crypto.randomUUID()}/messages`, { body: 'hi' })).status).toBe(404);
  });

  it('allows 30 messages a minute per person, then answers 429 with a plain message', async () => {
    const team = await teamId(repC);
    for (let i = 0; i < 30; i++) expect((await post(repC, team, `fast ${i}`)).status).toBe(201);
    const r = await post(repC, team, 'one too many');
    expect(r.status).toBe(429);
    expect(String((r.body as unknown as { error: string }).error)).toMatch(/too fast/);
    // Someone else is not held up.
    expect((await post(repB, team, 'still fine')).status).toBe(201);
  });

  it("keeps a removed person's messages, with their name; their direct chat no longer takes messages", async () => {
    const gone = await staff('Deepa Leaving', 'rep');
    const team = await teamId(gone);
    const d = await direct(gone, manager);
    await post(gone, team, 'Bye all');
    await post(gone, d.id, 'Handing over my leads');
    await sql()`update sales_staff set removed_at = now() where user_id = ${gone}::uuid`;
    roles.delete(gone);

    const teamPage = await api<SalesChatPage>(manager, 'GET', `/chat/threads/${team}/messages`);
    expect(teamPage.body.messages.find((m) => m.body === 'Bye all')).toMatchObject({ authorId: gone, authorName: 'Deepa Leaving' });
    const dm = await api<SalesChatPage>(manager, 'GET', `/chat/threads/${d.id}/messages`);
    expect(dm.body.messages.map((m) => [m.authorName, m.body])).toEqual([['Deepa Leaving', 'Handing over my leads']]);
    const t = (await threads(manager)).find((x) => x.id === d.id)!;
    expect(t).toMatchObject({ title: 'Deepa Leaving', other: { id: gone, available: false } });
    expect((await post(manager, d.id, 'Are you there?')).status).toBe(400);
    // They are not on the team any more: no new chat with them.
    expect((await api(repA, 'POST', '/chat/direct', { userId: gone })).status).toBe(404);
  });
});

describe('live events', () => {
  it('chat.message goes to both people of a direct chat (the author too), to everyone for the team room; chat.read to self', async () => {
    const spy = vi.spyOn(salesRealtime, 'publish');
    try {
      const d = await direct(repA, repB);
      const m = await post(repA, d.id, 'Live hello');
      expect(spy).toHaveBeenCalledWith(expect.arrayContaining([repA, repB]), { type: 'chat.message', threadId: d.id, messageId: m.body.id });
      expect((spy.mock.calls.at(-1)![0] as string[]).sort()).toEqual([repA, repB].sort());

      const team = await teamId(repA);
      const t = await post(repA, team, 'Live team hello');
      const call = spy.mock.calls.find((c) => (c[1] as { messageId?: string }).messageId === t.body.id)!;
      expect(call[0]).toEqual(expect.arrayContaining([owner, manager, repA, repB, repC]));

      spy.mockClear();
      await api(repB, 'POST', `/chat/threads/${d.id}/read`);
      expect(spy).toHaveBeenCalledWith([repB], { type: 'chat.read', threadId: d.id });
    } finally {
      spy.mockRestore();
    }
  });
});

describe('phone push', () => {
  it('goes to the other person for direct messages only, at most once a minute per thread', async () => {
    const d = await direct(repB, manager);
    await post(repB, d.id, 'Can you call Advocate Ravi today? '.repeat(10));
    await post(repB, d.id, 'Second one, within the minute');
    const team = await teamId(repB);
    await post(repB, team, 'Team room: no push');
    await new Promise((r) => setTimeout(r, 50));
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ userId: manager, title: 'Message from Bala Rep', url: `/sales/chat/${d.id}` });
    expect(pushes[0]!.body).toHaveLength(120);
    // No bell rows for chat.
    expect((await sql()<{ n: number }[]>`select count(*)::int as n from crm_notifications where user_id = ${manager}::uuid`)[0]!.n).toBe(0);
    // The other way round is its own recipient.
    await post(manager, d.id, 'Yes');
    await new Promise((r) => setTimeout(r, 50));
    expect(pushes.map((p) => p.userId)).toEqual([manager, repB]);
  });
});
