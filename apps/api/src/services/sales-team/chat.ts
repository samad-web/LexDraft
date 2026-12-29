/**
 * Sales team chat (Phase 2, build-docs/features/sales-team.md, migration 0172).
 *
 * One 'team' room for everyone on the team (SalesMe.team: staff not removed,
 * plus active superadmins) and two-person chats. The rules, all on the server:
 *
 *   - The team room is open to every member. A direct chat is open only to its
 *     two people; anyone else (managers and the owner too) gets 404. Nobody
 *     reads other people's private chats.
 *   - "About a deal": the author must be able to see the lead (scope.ts),
 *     otherwise 404. Each viewer gets the link only when they can see that
 *     lead too, so a rep never learns the name of another rep's lead.
 *   - Unread = messages after the viewer's last_read_at that are not their
 *     own. With no read row yet, only messages since the person joined count
 *     (a new rep does not start with the whole team history unread).
 *   - 30 messages a minute per person (429).
 *   - Live: after the commit, 'chat.message' to every member of the thread
 *     (the author too, for their other devices); 'chat.read' to self.
 *   - Phone push for direct messages only, at most one per thread per
 *     recipient a minute, and no crm_notifications row (the bell stays calm).
 */
import type { SalesAssignee, SalesChatMessage, SalesChatPage, SalesChatSendInput, SalesChatThread, SalesViewerRole } from '@lexdraft/types';
import { BadRequestError, NotFoundError, TooManyRequestsError } from '../../lib/errors';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { publishSales, pushSales } from './alerts';
import { isManager, visibleLead, type Viewer } from './scope';
import { assignees } from './today';

export const CHAT_BODY_MAX = 4000;
export const CHAT_PAGE_DEFAULT = 50;
export const CHAT_PAGE_MAX = 100;
const SEND_LIMIT = 30;
const SEND_WINDOW_MS = 60_000;
const PUSH_GAP_MS = 60_000;
const PUSH_PREVIEW = 120;

// ---- in-memory limits (one replica's view is enough for both) ---------------

const sent = new Map<string, number[]>();
const pushedAt = new Map<string, number>();

/** Throws 429 when this person sent 30 messages in the last minute. */
function checkSendLimit(userId: string, now = Date.now()): void {
  const recent = (sent.get(userId) ?? []).filter((t) => t > now - SEND_WINDOW_MS);
  if (recent.length >= SEND_LIMIT) {
    sent.set(userId, recent);
    throw new TooManyRequestsError('You are sending messages too fast. Wait a minute and try again.', { code: 'chat_rate_limited' });
  }
  recent.push(now);
  sent.set(userId, recent);
  if (sent.size > 5000) for (const [k, v] of sent) if (!v.some((t) => t > now - SEND_WINDOW_MS)) sent.delete(k);
}

/** True when this recipient may get a push for this thread now (and records it). */
export function pushAllowed(threadId: string, userId: string, now = Date.now()): boolean {
  const key = `${threadId}:${userId}`;
  const last = pushedAt.get(key);
  if (last !== undefined && now - last < PUSH_GAP_MS) return false;
  pushedAt.set(key, now);
  if (pushedAt.size > 5000) for (const [k, t] of pushedAt) if (now - t >= PUSH_GAP_MS) pushedAt.delete(k);
  return true;
}

/** Tests only: forget the send and push limits. */
export function resetChatLimits(): void {
  sent.clear();
  pushedAt.clear();
}

// ---- rows -----------------------------------------------------------------

interface ThreadRow {
  id: string;
  kind: 'team' | 'direct';
  user_low: string | null;
  user_high: string | null;
}

interface ThreadListRow extends ThreadRow {
  last_body: string | null;
  last_author_id: string | null;
  last_author_name: string | null;
  last_at: Date | null;
  unread: number;
  other_id: string | null;
  other_name: string | null;
  other_role: 'rep' | 'manager' | null;
  other_superadmin: boolean | null;
  other_available: boolean | null;
}

interface MessageRow {
  id: string;
  thread_id: string;
  author_id: string | null;
  author_name: string | null;
  body: string;
  lead_id: string | null;
  lead_name: string | null;
  created_at: Date;
  cursor: string;
}

/** The people who may chat (SalesMe.team). */
export const chatMembers = (): Promise<SalesAssignee[]> => assignees();

const otherOf = (t: ThreadRow, me: string): string | null =>
  t.kind !== 'direct' ? null : t.user_low === me ? t.user_high : t.user_low;

/** The team room's id (seeded by 0172; made again here if it is ever missing). */
async function teamThreadId(sql: Sql): Promise<string> {
  const [r] = await sql<{ id: string }[]>`select id from sales_chat_threads where kind = 'team'`;
  if (r) return r.id;
  await sql`insert into sales_chat_threads (kind) values ('team') on conflict (kind) where kind = 'team' do nothing`;
  const [again] = await sql<{ id: string }[]>`select id from sales_chat_threads where kind = 'team'`;
  return again!.id;
}

/** The thread, if this viewer is in it; 404 otherwise (a private chat tells nothing). */
async function openThread(sql: Sql, v: Viewer, id: string): Promise<ThreadRow> {
  const [t] = await sql<ThreadRow[]>`
    select id, kind, user_low, user_high from sales_chat_threads
     where id = ${id}::uuid and (kind = 'team' or user_low = ${v.id}::uuid or user_high = ${v.id}::uuid)`;
  if (!t) throw new NotFoundError('Chat not found');
  return t;
}

/** Threads this viewer is in, with the last message and the unread count. `only` = one thread. */
async function threadRows(sql: Sql, v: Viewer, only?: string): Promise<ThreadListRow[]> {
  return sql<ThreadListRow[]>`
    with me as (select created_at from users where id = ${v.id}::uuid)
    select t.id, t.kind, t.user_low, t.user_high,
      lm.body as last_body, lm.author_id as last_author_id, lm.author_name as last_author_name, lm.created_at as last_at,
      (select count(*)::int from sales_chat_messages m
        where m.thread_id = t.id and m.author_id is distinct from ${v.id}::uuid
          and m.created_at > coalesce(r.last_read_at, (select created_at from me), '-infinity'::timestamptz)) as unread,
      o.id as other_id, o.name as other_name, o.sales_role as other_role, o.is_superadmin as other_superadmin,
      (o.status = 'active' and (o.is_superadmin or (s.user_id is not null and s.removed_at is null and s.available))) as other_available
    from sales_chat_threads t
    left join sales_chat_reads r on r.thread_id = t.id and r.user_id = ${v.id}::uuid
    left join lateral (
      select m.body, m.author_id, u.name as author_name, m.created_at
        from sales_chat_messages m left join users u on u.id = m.author_id
       where m.thread_id = t.id order by m.created_at desc, m.id desc limit 1) lm on true
    left join users o on t.kind = 'direct'
      and o.id = case when t.user_low = ${v.id}::uuid then t.user_high else t.user_low end
    left join sales_staff s on s.user_id = o.id
    where (t.kind = 'team' or t.user_low = ${v.id}::uuid or t.user_high = ${v.id}::uuid)
      ${only ? sql`and t.id = ${only}::uuid` : sql``}
    order by (t.kind = 'team') desc, coalesce(t.last_message_at, t.created_at) desc, t.id`;
}

function toThread(r: ThreadListRow, v: Viewer): SalesChatThread {
  const other: SalesAssignee | null = r.kind === 'direct' && r.other_id
    ? {
      id: r.other_id,
      name: r.other_name ?? 'Former member',
      role: (r.other_role ?? (r.other_superadmin ? 'owner' : 'rep')) as SalesViewerRole,
      available: !!r.other_available,
    }
    : null;
  return {
    id: r.id,
    kind: r.kind,
    title: r.kind === 'team' ? 'Team' : other?.name ?? 'Former member',
    other,
    lastMessage: r.last_at
      ? { body: r.last_body ?? '', authorName: r.last_author_name, createdAt: r.last_at.toISOString(), mine: r.last_author_id === v.id }
      : null,
    unread: r.unread,
  };
}

/** Messages with the lead link filtered for this viewer. */
function messageSelect(sql: Sql, v: Viewer) {
  // Managers and the owner see every lead; a rep only their own.
  const canSee = isManager(v) ? sql`true` : sql`l.assigned_to_id = ${v.id}::uuid`;
  return sql`
    select m.id, m.thread_id, m.author_id, u.name as author_name, m.body, m.created_at,
      case when l.id is not null and ${canSee} then l.id end as lead_id,
      case when l.id is not null and ${canSee} then l.name end as lead_name,
      to_char(m.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor
    from sales_chat_messages m
    left join users u on u.id = m.author_id
    left join crm_leads l on l.id = m.lead_id`;
}

function toMessage(r: MessageRow, v: Viewer): SalesChatMessage {
  return {
    id: r.id,
    threadId: r.thread_id,
    authorId: r.author_id,
    authorName: r.author_name,
    mine: r.author_id === v.id,
    body: r.body,
    lead: r.lead_id && r.lead_name ? { id: r.lead_id, name: r.lead_name } : null,
    createdAt: r.created_at.toISOString(),
  };
}

// ---- API ------------------------------------------------------------------

/** GET /chat/threads: Team first, then direct chats by last message, newest first. */
export async function listThreads(v: Viewer): Promise<SalesChatThread[]> {
  const sql = sqlOrThrow();
  await teamThreadId(sql);
  return (await threadRows(sql, v)).map((r) => toThread(r, v));
}

/** POST /chat/direct: the chat with this person, made if it is new. */
export async function openDirect(v: Viewer, userId: string): Promise<SalesChatThread> {
  if (userId === v.id) throw new BadRequestError('You cannot start a chat with yourself.', { code: 'chat_self' });
  const members = await chatMembers();
  if (!members.some((m) => m.id === userId)) throw new NotFoundError('This person is not on the sales team.');
  const sql = sqlOrThrow();
  const [low, high] = v.id < userId ? [v.id, userId] : [userId, v.id];
  await sql`
    insert into sales_chat_threads (kind, user_low, user_high) values ('direct', ${low}::uuid, ${high}::uuid)
    on conflict (user_low, user_high) where kind = 'direct' do nothing`;
  const [t] = await sql<{ id: string }[]>`
    select id from sales_chat_threads where kind = 'direct' and user_low = ${low}::uuid and user_high = ${high}::uuid`;
  const [row] = await threadRows(sql, v, t!.id);
  return toThread(row!, v);
}

/** GET /chat/threads/:id/messages: a page, oldest first; nextBefore for older ones. */
export async function listMessages(v: Viewer, threadId: string, opts: { before?: string | null; limit?: number } = {}): Promise<SalesChatPage> {
  const sql = sqlOrThrow();
  await openThread(sql, v, threadId);
  const limit = Math.min(Math.max(Math.round(opts.limit ?? CHAT_PAGE_DEFAULT), 1), CHAT_PAGE_MAX);
  const rows = await sql<MessageRow[]>`
    ${messageSelect(sql, v)}
    where m.thread_id = ${threadId}::uuid ${opts.before ? sql`and m.created_at < ${opts.before}::timestamptz` : sql``}
    order by m.created_at desc, m.id desc
    limit ${limit + 1}`;
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    messages: page.reverse().map((r) => toMessage(r, v)),
    nextBefore: more ? page[0]!.cursor : null,
  };
}

/** POST /chat/threads/:id/messages. */
export async function sendMessage(v: Viewer, threadId: string, input: SalesChatSendInput): Promise<SalesChatMessage> {
  const body = (input.body ?? '').trim();
  if (!body) throw new BadRequestError('Write a message first.', { code: 'chat_empty' });
  if (body.length > CHAT_BODY_MAX) throw new BadRequestError(`A message can be at most ${CHAT_BODY_MAX} letters.`, { code: 'chat_too_long' });
  const sql = sqlOrThrow();
  const thread = await openThread(sql, v, threadId);
  const members = await chatMembers();
  const memberIds = members.map((m) => m.id);
  const otherId = otherOf(thread, v.id);
  if (otherId && !memberIds.includes(otherId)) {
    throw new BadRequestError('This person is no longer on the sales team.', { code: 'chat_member_gone' });
  }
  // The author must be able to see the deal (404 otherwise, as everywhere in /api/sales).
  const leadId = input.leadId ? (await visibleLead(v, input.leadId)).id : null;
  checkSendLimit(v.id);

  const [row] = await sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    const [m] = await tx<{ id: string; created_at: Date }[]>`
      insert into sales_chat_messages (thread_id, author_id, body, lead_id)
      values (${threadId}::uuid, ${v.id}::uuid, ${body}, ${leadId})
      returning id, created_at`;
    await tx`update sales_chat_threads set last_message_at = ${m!.created_at} where id = ${threadId}::uuid`;
    // Writing in a chat means you have read it.
    await tx`
      insert into sales_chat_reads (thread_id, user_id, last_read_at) values (${threadId}::uuid, ${v.id}::uuid, ${m!.created_at})
      on conflict (thread_id, user_id) do update set last_read_at = greatest(sales_chat_reads.last_read_at, excluded.last_read_at)`;
    return tx<MessageRow[]>`${messageSelect(tx, v)} where m.id = ${m!.id}::uuid`;
  }) as MessageRow[];
  const message = toMessage(row!, v);

  // After the commit: live event to everyone in the thread (the author's other devices too).
  const to = thread.kind === 'team' ? [...new Set([...memberIds, v.id])] : [thread.user_low!, thread.user_high!];
  await publishSales(to, { type: 'chat.message', threadId, messageId: message.id });

  // Push: direct messages only, one a minute per thread per person.
  if (otherId && pushAllowed(threadId, otherId)) {
    const name = members.find((m) => m.id === v.id)?.name ?? message.authorName ?? 'your team';
    void pushSales([otherId], {
      title: `Message from ${name}`,
      body: body.slice(0, PUSH_PREVIEW),
      url: `/sales/chat/${threadId}`,
      tag: `sales-chat-${threadId}`,
    });
  }
  return message;
}

/** POST /chat/threads/:id/read: everything in the thread up to now is read. */
export async function markRead(v: Viewer, threadId: string): Promise<void> {
  const sql = sqlOrThrow();
  await openThread(sql, v, threadId);
  await sql`
    insert into sales_chat_reads (thread_id, user_id, last_read_at) values (${threadId}::uuid, ${v.id}::uuid, now())
    on conflict (thread_id, user_id) do update set last_read_at = greatest(sales_chat_reads.last_read_at, excluded.last_read_at)`;
  await publishSales([v.id], { type: 'chat.read', threadId });
}

/** GET /chat/unread: the Chat tab's badge. */
export async function unreadTotal(v: Viewer): Promise<{ total: number }> {
  const sql = sqlOrThrow();
  const rows = await threadRows(sql, v);
  return { total: rows.reduce((n, r) => n + r.unread, 0) };
}
