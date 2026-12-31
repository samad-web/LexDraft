import type {
  BlogCommentStatus, BlogGuideDetail, BlogInboxItem, BlogInboxPage, BlogOverview, BlogSignInStarted, BlogStaffMe, GuideIndex,
} from '@lexdraft/types';

// Calls of the blog manager app (build-docs/features/blog-manager.md). It has its own accounts and its
// own httpOnly cookie, so it does not use lib/api: that client adds the DifAi account's token and signs
// that account out on some errors. Nothing here reads or writes the DifAi session.

const B = '/api/blog-manager';

export class BlogApiError extends Error {
  constructor(readonly status: number, readonly code: string | null, message: string | null) {
    super(message ?? '');
    this.name = 'BlogApiError';
  }
}

/** Told when a signed-in call answers 401: the session ended or the account was removed. */
let onSignedOut: (() => void) | null = null;
export function setSignedOutListener(fn: (() => void) | null): void { onSignedOut = fn; }

/** The sentence written for the person in a refused form. The checker's own wording ("Invalid uuid") has no full stop. */
function fieldMessage(details: unknown): string | null {
  const fields = Object.values((details as { fieldErrors?: Record<string, unknown> } | null | undefined)?.fieldErrors ?? {}).flat();
  return fields.find((m): m is string => typeof m === 'string' && /\.$/.test(m)) ?? null;
}

interface CallOptions {
  body?: unknown;
  query?: Record<string, string | number | null | undefined>;
  /** Sign-in steps and "who am I": a 401 is an answer there, not the end of a session. */
  signIn?: boolean;
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return null; }
}

async function call<T>(method: 'GET' | 'POST', path: string, { body, query, signIn }: CallOptions = {}): Promise<T> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== null && v !== undefined && v !== '') q.set(k, String(v));
  const qs = q.toString();
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(`${B}${path}${qs ? `?${qs}` : ''}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: 'application/json', ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
    });
    data = await readJson(res);
  } catch {
    throw new BlogApiError(0, 'network', null);
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: unknown; code?: unknown; details?: unknown };
    if (res.status === 401 && !signIn) onSignedOut?.();
    throw new BlogApiError(res.status, typeof d.code === 'string' ? d.code : null, d.code === 'VALIDATION_ERROR' ? fieldMessage(d.details) : typeof d.error === 'string' ? d.error : null);
  }
  if (data === null) throw new BlogApiError(502, 'bad_answer', null); // a page instead of data
  return data as T;
}

export type InboxType = BlogInboxItem['type'];
export interface InboxQuery { type: InboxType; status: BlogCommentStatus; slug?: string | null; before?: string | null }

const id = encodeURIComponent;

export const blogsApi = {
  signIn: (body: { email: string; password: string }) => call<BlogSignInStarted>('POST', '/sign-in', { body, signIn: true }),
  verify: (body: { challengeId: string; code: string }) => call<unknown>('POST', '/sign-in/verify', { body, signIn: true }),
  setPassword: (body: { token: string; password: string }) => call<unknown>('POST', '/set-password', { body, signIn: true }),
  signOut: () => call<unknown>('POST', '/sign-out', { signIn: true }),
  /** Null when nobody is signed in. */
  me: () => call<BlogStaffMe>('GET', '/me', { signIn: true }).catch((e: unknown) => {
    if (errorStatus(e) === 401) return null;
    throw e;
  }),

  overview: (days: number) => call<BlogOverview>('GET', '/overview', { query: { days } }),
  guide: (slug: string, days: number) => call<BlogGuideDetail>('GET', `/guides/${id(slug)}`, { query: { days } }),
  inbox: (q: InboxQuery) => call<BlogInboxPage>('GET', '/inbox', { query: { ...q } }),
  decide: (commentId: string, status: 'approved' | 'rejected') => call<unknown>('POST', `/comments/${id(commentId)}/decision`, { body: { status } }),
  reply: (commentId: string, body: string) => call<unknown>('POST', `/comments/${id(commentId)}/reply`, { body: { body } }),
  remove: (type: InboxType, itemId: string) => call<unknown>('POST', `/${type === 'comment' ? 'comments' : 'responses'}/${id(itemId)}/delete`),
  removeReply: (replyId: string) => call<unknown>('POST', `/replies/${id(replyId)}/delete`),
  done: (responseId: string, done: boolean) => call<unknown>('POST', `/responses/${id(responseId)}/done`, { body: { done } }),
};

/** /guide-index.json, written by the web build: the names behind the ids. No sign-in, no cookie. */
export async function loadGuideIndex(): Promise<GuideIndex> {
  let res: Response;
  try {
    res = await fetch('/guide-index.json', { credentials: 'omit', headers: { accept: 'application/json' } });
  } catch {
    throw new BlogApiError(0, 'network', null);
  }
  const data = res.ok ? ((await readJson(res)) as GuideIndex | null | undefined) : null;
  if (!data || !Array.isArray(data.guides)) throw new BlogApiError(res.ok ? 502 : res.status, 'no_index', null);
  return data;
}

export const errorStatus = (e: unknown): number | null => (e instanceof BlogApiError ? e.status : null);

/** One plain sentence for an error. The server's own sentence is used only for what the person can act on. */
export function errorText(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!(e instanceof BlogApiError)) return fallback;
  if (e.status === 0) return 'No connection. Check your internet and try again.';
  if (e.status >= 500) return 'DifAi is not answering right now. Please try again in a minute.';
  if (e.message && !/validation failed|not found/i.test(e.message)) return e.message;
  if (e.status === 429) return 'Too many tries. Please wait 15 minutes and try again.';
  return fallback;
}

const ROOT = ['difai-blogs'] as const;
export const blogsKeys = {
  root: ROOT,
  me: [...ROOT, 'me'] as const,
  ended: [...ROOT, 'ended'] as const,
  index: [...ROOT, 'index'] as const,
  overviewAll: [...ROOT, 'overview'] as const,
  overview: (days: number) => [...ROOT, 'overview', days] as const,
  guideAll: [...ROOT, 'guide'] as const,
  guide: (slug: string, days: number) => [...ROOT, 'guide', slug, days] as const,
  inboxAll: [...ROOT, 'inbox'] as const,
  inbox: (q: InboxQuery) => [...ROOT, 'inbox', q.type, q.status, q.slug ?? ''] as const,
};
