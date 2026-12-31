/**
 * Comments and private responses from readers, for the blog managers
 * (build-docs/features/blog-manager.md). Visitor ids are never given out.
 */
import type { BlogCommentStatus, BlogInboxItem, BlogInboxPage } from '@lexdraft/types';
import { db } from '../../db/client';
import { HttpError, NotFoundError } from '../../lib/errors';

export const PAGE = 50;

export interface InboxFilter { type?: 'comment' | 'response'; status?: BlogCommentStatus; slug?: string; before?: { at: string; id: string | null }; id?: string }

function database() {
  const sql = db();
  if (!sql) throw new HttpError(503, 'This is not available right now. Try again in a few minutes.', { code: 'unavailable', expose: true });
  return sql;
}

/** `before`: an ISO time, or the `next` of a page (time~id, exact to the microsecond so nothing is skipped or shown twice). */
export function parseBefore(s: string): { at: string; id: string | null } | null {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?Z)(?:~([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))?$/i.exec(s);
  // Date.parse turns 31 February into March; Postgres refuses it.
  if (!m || Number.isNaN(Date.parse(m[1]!)) || new Date(m[1]!).getUTCDate() !== Number(m[1]!.slice(8, 10))) return null;
  return { at: m[1]!, id: m[2]?.toLowerCase() ?? null };
}

async function find(f: InboxFilter, limit: number): Promise<Array<BlogInboxItem & { cursor: string }>> {
  const sql = database();
  const before = f.before
    ? f.before.id
      ? sql`and (created_at, id) < (${f.before.at}::text::timestamptz, ${f.before.id}::uuid)`
      : sql`and created_at < ${f.before.at}::text::timestamptz`
    : sql``;
  const common = sql`${f.slug ? sql`and slug = ${f.slug}` : sql``} ${f.id ? sql`and id = ${f.id}::uuid` : sql``} ${before}
    order by created_at desc, id desc limit ${limit}`;
  const comments = sql`select id, 'comment' as type, slug, name, body, null as choice, status, created_at
    from guide_comments where ${f.type !== 'response'} ${f.status ? sql`and status = ${f.status}` : sql``} ${common}`;
  // A response is waiting until someone marks it done; it is never rejected.
  const status = f.status === 'pending' ? sql`and done_at is null` : f.status === 'approved' ? sql`and done_at is not null`
    : f.status === 'rejected' ? sql`and false` : sql``;
  const responses = sql`select id, 'response' as type, slug, null as name, body, choice,
      case when done_at is null then 'pending' else 'approved' end as status, created_at
    from guide_responses where ${f.type !== 'comment'} ${status} ${common}`;
  const rows = await sql<(Omit<BlogInboxItem, 'at' | 'replies'> & { created_at: Date; exact: string })[]>`
    select *, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as exact
    from ((${comments}) union all (${responses})) t order by created_at desc, id desc limit ${limit}`;
  const ids = rows.filter((r) => r.type === 'comment').map((r) => r.id);
  const replies = ids.length ? await sql<{ id: string; comment_id: string; body: string; at: Date; by: string | null }[]>`
    select r.id, r.comment_id, r.body, r.created_at as at, s.name as by
    from guide_comment_replies r left join blog_staff s on s.id = r.staff_id
    where r.comment_id = any(${ids}::uuid[]) order by r.created_at, r.id` : [];
  return rows.map((r) => ({
    id: r.id, type: r.type, slug: r.slug, name: r.name, body: r.body, choice: r.choice, status: r.status, at: r.created_at.toISOString(),
    replies: replies.filter((x) => x.comment_id === r.id).map((x) => ({ id: x.id, body: x.body, at: x.at.toISOString(), by: x.by ?? 'DifAi' })),
    cursor: `${r.exact}~${r.id}`,
  }));
}

const plain = ({ cursor: _cursor, ...item }: BlogInboxItem & { cursor: string }): BlogInboxItem => item;

async function one(type: 'comment' | 'response', id: string): Promise<BlogInboxItem> {
  const [item] = await find({ type, id }, 1);
  if (!item) throw new NotFoundError(type === 'comment' ? 'This comment no longer exists.' : 'This response no longer exists.', { code: 'not_found' });
  return plain(item);
}

export const blogInbox = {
  async list(f: InboxFilter): Promise<BlogInboxPage> {
    const rows = await find(f, PAGE + 1);
    const page = rows.slice(0, PAGE);
    return { items: page.map(plain), next: rows.length > PAGE ? page[PAGE - 1]!.cursor : null };
  },

  /** 'pending' puts a comment back in the queue (and off the site). */
  async decide(id: string, status: BlogCommentStatus, staffId: string): Promise<BlogInboxItem> {
    const by = status === 'pending' ? null : staffId;
    await database()`update guide_comments set status = ${status}, decided_by = ${by}::uuid,
      decided_at = ${by ? new Date() : null} where id = ${id}::uuid`;
    return one('comment', id);
  },

  /** Shown on the site under the comment once the comment itself is approved. */
  async reply(id: string, body: string, staffId: string): Promise<BlogInboxItem> {
    const sql = database();
    await sql`insert into guide_comment_replies (comment_id, body, staff_id)
              select id, ${body}, ${staffId}::uuid from guide_comments where id = ${id}::uuid`;
    return one('comment', id);
  },

  /** For good, with its replies: a reader may ask for this at any time (privacy policy). */
  async remove(type: 'comment' | 'response', id: string): Promise<void> {
    const sql = database();
    const gone = type === 'comment'
      ? await sql`delete from guide_comments where id = ${id}::uuid returning id`
      : await sql`delete from guide_responses where id = ${id}::uuid returning id`;
    if (!gone.length) throw new NotFoundError('This is not there any more.', { code: 'not_found' });
  },

  /** One reply of ours, for example to correct a mistake. The comment stays. */
  async removeReply(id: string): Promise<BlogInboxItem> {
    const [r] = await database()<{ comment_id: string }[]>`delete from guide_comment_replies where id = ${id}::uuid returning comment_id`;
    if (!r) throw new NotFoundError('This reply is not there any more.', { code: 'not_found' });
    return one('comment', r.comment_id);
  },

  async setDone(id: string, done: boolean, staffId: string): Promise<BlogInboxItem> {
    await database()`update guide_responses set
      done_at = case when ${done} then coalesce(done_at, now()) end,
      done_by = case when ${done} then coalesce(done_by, ${staffId}::uuid) end where id = ${id}::uuid`;
    return one('response', id);
  },
};
