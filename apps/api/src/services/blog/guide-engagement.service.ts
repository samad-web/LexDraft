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

/** The newest this many approved comments are shown on a guide. */
const SHOWN = 200;

/** A database error may quote the row: only its code is logged. */
export const errCode = (err: unknown): string =>
  String((err as { code?: unknown } | null)?.code ?? (err as Error | null)?.name ?? 'unknown');

const noDatabase = () => new HttpError(503, 'This is not available right now. Try again in a few minutes.', { code: 'unavailable', expose: true });

function database() {
  const sql = db();
  if (!sql) throw noDatabase();
  return sql;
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

  /** No visitor id: a name must never sit beside a reader's answers. */
  async addComment(slug: string, c: { name: string; body: string }): Promise<void> {
    await database()`insert into guide_comments (slug, name, body) values (${slug}, ${c.name}, ${c.body})`;
  },

  async addResponse(slug: string, r: { body: string; choice?: string }): Promise<void> {
    await database()`insert into guide_responses (slug, body, choice) values (${slug}, ${r.body}, ${r.choice ?? null})`;
  },

  /** Approved comments only, oldest first. Nothing about the visitor or the staff member. */
  async publicComments(slug: string): Promise<GuideCommentsResponse> {
    const sql = database();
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

  /** The privacy policy promises 13 months. Comments that show on the site stay until someone removes them. */
  async purgeOld(): Promise<number> {
    const sql = db();
    if (!sql) return 0;
    const n = await Promise.all([
      sql`delete from guide_events where at < now() - interval '13 months'`,
      sql`delete from guide_responses where created_at < now() - interval '13 months'`,
      sql`delete from guide_comments where status <> 'approved' and created_at < now() - interval '13 months'`,
    ]);
    return n.reduce((sum, r) => sum + r.count, 0);
  },
};
