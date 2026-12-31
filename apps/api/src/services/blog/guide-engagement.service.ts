/**
 * What readers do on the guide pages (build-docs/features/blog-manager.md):
 * the anonymous events, public comments and private responses. No IP address
 * and no user agent reaches this file, and reader text never reaches a log line.
 */
import type { GuideCommentPublic, GuideCommentsResponse } from '@lexdraft/types';
import { db } from '../../db/client';
import { HttpError } from '../../lib/errors';
import type { GuideEvent } from '../../lib/guide-input';
import { logger } from '../../logger';

/** Comments, and separately responses, one visitor id may send in an India day. */
export const MAX_A_DAY = 5;
/** The newest this many approved comments are shown on a guide. */
const SHOWN = 200;

/** A database error may quote the row: only its code is logged. */
export const errCode = (err: unknown): string =>
  String((err as { code?: unknown } | null)?.code ?? (err as Error | null)?.name ?? 'unknown');

const noDatabase = () => new HttpError(503, 'This is not available right now. Try again in a few minutes.', { code: 'unavailable', expose: true });

type Kind = 'guide_comments' | 'guide_responses';

/** Insert, unless this visitor already sent MAX_A_DAY today. The lock makes two at once count each other. */
async function insertOnce(table: Kind, vid: string | undefined, row: Record<string, string | null>): Promise<boolean> {
  const sql = db();
  if (!sql) throw noDatabase();
  return sql.begin(async (tx) => {
    if (vid) {
      await tx`select pg_advisory_xact_lock(hashtextextended(${`${table}:${vid}`}, 0))`;
      const [c] = await tx<{ n: number }[]>`
        select count(*)::int as n from ${tx(table)} where vid = ${vid}
          and created_at >= date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'`;
      if ((c?.n ?? 0) >= MAX_A_DAY) return false;
    }
    await tx`insert into ${tx(table)} ${tx({ ...row, vid: vid ?? null })}`;
    return true;
  });
}

export const guideEngagement = {
  /** Never throws: a lost count is not worth an error on a public page. */
  async event(e: GuideEvent): Promise<void> {
    const sql = db();
    if (!sql) return;
    try {
      await sql`insert into guide_events (sid, vid, slug, kind, q, choice, ok)
                values (${e.sid}, ${e.vid}, ${e.slug}, ${e.kind}, ${e.q}, ${e.choice}, ${e.ok})`;
    } catch (err) {
      logger.warn({ code: errCode(err) }, 'guide event not saved');
    }
  },

  /** False when this visitor already sent today's share. */
  addComment: (slug: string, c: { name: string; body: string; vid?: string }): Promise<boolean> =>
    insertOnce('guide_comments', c.vid, { slug, name: c.name, body: c.body }),

  addResponse: (slug: string, r: { body: string; choice?: string; vid?: string }): Promise<boolean> =>
    insertOnce('guide_responses', r.vid, { slug, body: r.body, choice: r.choice ?? null }),

  /** Approved comments only, oldest first. Nothing about the visitor or the staff member. */
  async publicComments(slug: string): Promise<GuideCommentsResponse> {
    const sql = db();
    if (!sql) throw noDatabase();
    const rows = await sql<{ id: string; name: string; body: string; at: Date }[]>`
      select id, name, body, created_at as at from guide_comments
      where slug = ${slug} and status = 'approved' order by created_at desc, id desc limit ${SHOWN}`;
    if (!rows.length) return { items: [] };
    const replies = await sql<{ id: string; comment_id: string; body: string; at: Date }[]>`
      select id, comment_id, body, created_at as at from guide_comment_replies
      where comment_id = any(${rows.map((r) => r.id)}::uuid[]) order by created_at, id`;
    const items = rows.reverse().map((r): GuideCommentPublic => ({
      id: r.id, name: r.name, body: r.body, at: r.at.toISOString(),
      replies: replies.filter((x) => x.comment_id === r.id).map((x) => ({ id: x.id, body: x.body, at: x.at.toISOString() })),
    }));
    return { items };
  },
};
