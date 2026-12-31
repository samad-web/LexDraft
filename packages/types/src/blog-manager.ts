/**
 * DifAi Blogs (build-docs/features/blog-manager.md): what readers do on the guide pages, and the
 * separate blog manager app at /blogs. Shared by the API, the manager app and the static pages.
 */

export type GuideEventKind = 'check' | 'check_done' | 'path' | 'need' | 'pdf' | 'share' | 'reaction';

/** The emoji buttons. `place`: under the test ('check') or at the end of the blog ('guide'). */
export type GuideReaction = 'love' | 'helpful' | 'confused' | 'not_helpful';
export type GuideReactionPlace = 'check' | 'guide';
export const GUIDE_REACTIONS: ReadonlyArray<{ id: GuideReaction; emoji: string; label: string }> = [
  { id: 'love', emoji: '\u{1F60D}', label: 'Loved it' },
  { id: 'helpful', emoji: '\u{1F44D}', label: 'Helpful' },
  { id: 'confused', emoji: '\u{1F914}', label: 'Still confused' },
  { id: 'not_helpful', emoji: '\u{1F44E}', label: 'Not helpful' },
];
/** A reader's last reaction in each place counts: they may change their mind. */
export interface BlogReactionCount { place: GuideReactionPlace; reaction: GuideReaction; readers: number }

/** POST /api/guides/events (navigator.sendBeacon, text/plain JSON). Always answered 204. */
export interface GuideEventBody {
  vid: string;
  sid: string;
  slug: string;
  kind: GuideEventKind;
  /** check: id of the question. reaction: the place, 'check' or 'guide'. Others: absent. */
  q?: string;
  /** check / need: id of the option. path: key of the ending. reaction: a GuideReaction. check_done: "0".."3" right. pdf: "guide", "answers", "notes" joined by "+". */
  choice?: string;
  /** check only. */
  ok?: boolean;
}

/** GET /api/guides/:slug/comments: approved comments only, oldest first. */
export interface GuideCommentPublic {
  id: string;
  name: string;
  body: string;
  at: string;
  replies: Array<{ id: string; body: string; at: string }>;
}
export interface GuideCommentsResponse { items: GuideCommentPublic[] }

/** POST /api/guides/:slug/comments. `website` is a trap field: people leave it empty. */
export interface GuideCommentBody { name: string; body: string; website?: string }
/** POST /api/guides/:slug/responses: a private note to DifAi on what the reader needs. Never shown on the site. */
/** `choice`: the need option picked before, or the reaction ('confused', 'not_helpful') that opened the box. */
export interface GuideResponseBody { body: string; choice?: string; website?: string }

/** /guide-index.json, written by the web build: names for the ids in the events. */
export interface GuideIndexEntry {
  slug: string;
  title: string;
  kind: 'guide' | 'format';
  published: string;
  updated: string;
  /** Which run posted it. Missing on guides from before 2027-01-01. */
  slot?: 'morning' | 'evening';
  check?: { title: string; questions: Array<{ id: string; q: string; options: Array<{ id: string; t: string; ok: boolean }> }> };
  path?: { title: string; ends: Array<{ id: string; t: string }> };
  need?: { q: string; options: Array<{ id: string; t: string }> };
}
export interface GuideIndex { built: string; target: { morning: number; evening: number }; guides: GuideIndexEntry[] }

// ---- The manager app ---------------------------------------------------------

export interface BlogStaffMe { id: string; name: string; email: string }
/** POST /api/blog-manager/sign-in: the password was right, a 6-digit code went to the email address. */
export interface BlogSignInStarted { challengeId: string; emailHint: string }

export interface BlogTotals {
  views: number; visitors: number;
  /** Readers who did at least one thing (answered, followed the path, picked a need, reacted, downloaded, shared). Comments and private notes carry no visitor id. */
  engaged: number;
  answers: number; checksFinished: number; paths: number; needs: number; pdfs: number; shares: number; comments: number; responses: number;
  /** Readers who pressed a reaction button. */
  reactions: number;
}
export interface BlogGuideRow extends BlogTotals { slug: string }
/** GET /api/blog-manager/overview?days=7|30|90. Days are Asia/Kolkata. */
export interface BlogOverview {
  days: number;
  totals: BlogTotals;
  /** The same totals for the period before, for the change arrows. */
  previous: BlogTotals;
  byDay: Array<{ day: string; views: number; engaged: number; answers: number }>;
  guides: BlogGuideRow[];
  waiting: { comments: number; responses: number };
  /** Over all blogs. */
  reactions: BlogReactionCount[];
  /** The need picked and the reactions of each blog that has any, so the app never asks blog by blog. */
  byGuide: Array<{ slug: string; needs: BlogGuideDetail['needs']; reactions: BlogReactionCount[] }>;
}
/** GET /api/blog-manager/guides/:slug?days=. A reader's first answer to a question counts, later ones do not. */
export interface BlogGuideDetail {
  slug: string;
  days: number;
  totals: BlogTotals;
  answers: Array<{ q: string; choice: string; readers: number; ok: boolean }>;
  score: Array<{ right: number; readers: number }>;
  pathEnds: Array<{ end: string; readers: number }>;
  needs: Array<{ choice: string; readers: number }>;
  reactions: BlogReactionCount[];
}

export type BlogCommentStatus = 'pending' | 'approved' | 'rejected';
export interface BlogInboxItem {
  id: string;
  type: 'comment' | 'response';
  slug: string;
  /** Null for a private response. */
  name: string | null;
  body: string;
  /** Response: the need option picked just before, or the reaction that opened the box, if any. */
  choice: string | null;
  /** Comment: moderation status. Response: 'pending' until marked done, then 'approved'. */
  status: BlogCommentStatus;
  at: string;
  replies: Array<{ id: string; body: string; at: string; by: string }>;
}
/** GET /api/blog-manager/inbox?type=comment|response&status=&slug=&before=<iso> (50 a page, newest first). */
export interface BlogInboxPage { items: BlogInboxItem[]; next: string | null }
