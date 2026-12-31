/**
 * Validation and clean-up of what readers send from the public guide pages
 * (build-docs/features/blog-manager.md). Pure functions: no database, no clock.
 * Reader text is data: plain text only, control characters out, cut nowhere
 * (too long is refused so the reader knows).
 */
import { z } from 'zod';
import type { GuideEventBody, GuideEventKind, GuideReaction, GuideReactionPlace } from '@lexdraft/types';

/** A beacon bigger than this is not read. */
export const EVENT_MAX_BYTES = 2048;
/** 1,500 characters fit even when every one is sent as a JSON \uXXXX escape. */
export const FORM_MAX_BYTES = 16 * 1024;

export const SLUG = /^[a-z0-9-]{3,120}$/;
const ID = /^[A-Za-z0-9+_-]{1,40}$/;
const KINDS = ['check', 'check_done', 'path', 'need', 'pdf', 'share', 'reaction'] as const satisfies readonly GuideEventKind[];
const PDF_PARTS = new Set(['guide', 'answers', 'notes']);
// Written out here: @lexdraft/types is for types only, it does not exist in the running container.
const PLACES: Record<GuideReactionPlace, true> = { check: true, guide: true };
const REACTIONS: Record<GuideReaction, true> = { love: true, helpful: true, confused: true, not_helpful: true };

/** Text-direction overrides and invisible marks that can disguise text. The joiners Indian scripts need (U+200C, U+200D) stay. */
const HIDDEN = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

/** One line of plain text. */
export const cleanLine = (s: string): string =>
  s.normalize('NFC').replace(HIDDEN, '').replace(/[\p{Cc}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Plain text that may have line breaks (at most one empty line in a row). */
export const cleanBody = (s: string): string =>
  s.normalize('NFC').replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(HIDDEN, '').replace(/(?!\n)\p{Cc}/gu, ' ')
    .replace(/[^\S\n]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/** Raw text is bounded before the clean-up so the clean-up is cheap. */
const line = (min: number, max: number, msg: string) =>
  z.string({ required_error: msg }).max(max * 4, msg).transform(cleanLine).pipe(z.string().min(min, msg).max(max, msg));
const body = (min: number, max: number, msg: string) =>
  z.string({ required_error: msg }).max(max * 4, msg).transform(cleanBody).pipe(z.string().min(min, msg).max(max, msg));
/** Malformed ids are dropped, never a reason to refuse someone's comment. */
const optionalId = z.string().regex(ID).optional().catch(undefined);

const BODY_MSG = 'Write between 5 and 1,500 characters.';
export const CommentInput = z.object({
  name: line(2, 60, 'Write your name, 2 to 60 characters.'),
  body: body(5, 1500, BODY_MSG),
  vid: optionalId,
});
export const ResponseInput = z.object({ body: body(5, 1500, BODY_MSG), choice: optionalId, vid: optionalId });
export const ReplyInput = z.object({ body: body(2, 1500, 'Write between 2 and 1,500 characters.') });

/** The trap field: people never see it, form-filling scripts fill it. */
export const trapped = (raw: unknown): boolean => {
  const w = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).website : undefined;
  return w !== undefined && w !== null && String(w).trim() !== '';
};

export interface GuideEvent { vid: string; sid: string; slug: string; kind: GuideEventKind; q: string | null; choice: string | null; ok: boolean | null }

const Base = z.object({
  vid: z.string().regex(ID),
  sid: z.string().regex(ID),
  slug: z.string().regex(SLUG),
  kind: z.enum(KINDS),
  q: z.string().regex(ID).optional(),
  choice: z.string().regex(ID).optional(),
  ok: z.boolean().optional(),
});

/** One beacon as stored, or null when it is not a valid one. Fields that do not belong to its kind are left out. */
export function parseGuideEvent(raw: unknown): GuideEvent | null {
  let v: unknown = raw;
  if (typeof raw === 'string') {
    if (raw.length > EVENT_MAX_BYTES) return null;
    try { v = JSON.parse(raw); } catch { return null; }
  }
  const r = Base.safeParse(v);
  if (!r.success) return null;
  const e = r.data satisfies GuideEventBody;
  const out: GuideEvent = { vid: e.vid, sid: e.sid, slug: e.slug, kind: e.kind, q: null, choice: null, ok: null };
  switch (e.kind) {
    case 'check':
      if (!e.q || !e.choice || e.ok === undefined) return null;
      return { ...out, q: e.q, choice: e.choice, ok: e.ok };
    case 'check_done':
      return e.choice && /^\d{1,2}$/.test(e.choice) ? { ...out, choice: String(Number(e.choice)) } : null;
    case 'path':
    case 'need':
      return e.choice ? { ...out, choice: e.choice } : null;
    case 'pdf': {
      const parts = (e.choice ?? '').split('+').filter((p) => PDF_PARTS.has(p));
      return { ...out, choice: parts.length ? [...new Set(parts)].join('+') : null };
    }
    case 'share':
      return out;
    case 'reaction':
      return e.q && Object.hasOwn(PLACES, e.q) && e.choice && Object.hasOwn(REACTIONS, e.choice) ? { ...out, q: e.q, choice: e.choice } : null;
  }
}
