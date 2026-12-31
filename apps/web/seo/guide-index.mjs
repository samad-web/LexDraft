// /guide-index.json for the blog manager app (packages/types/src/blog-manager.ts, GuideIndex): the published
// guides, when each went out, and the words behind the ids in the reader events. Public pages only.
import { INTERACTIVE, idOf } from './interactive.mjs';

/** Blogs a day, Monday to Saturday (owner 2026-12-31: morning and evening, 5 a day). */
export const TARGET = { morning: 3, evening: 2 };

const named = (list) => list.map((o) => ({ id: idOf(o.t), t: o.t }));

export function guideIndex(published, built = new Date().toISOString()) {
  return {
    built,
    target: TARGET,
    guides: published.filter((p) => p.kind === 'guide').map((p) => {
      const d = INTERACTIVE[p.slug];
      return {
        slug: p.slug, title: p.h1, kind: p.kind, published: p.published ?? p.updated, updated: p.updated,
        ...(p.slot ? { slot: p.slot } : {}),
        ...(d ? {
          check: { title: d.check.title, questions: d.check.questions.map((q) => ({ id: idOf(q.q), q: q.q, options: q.options.map((o) => ({ id: idOf(o.t), t: o.t, ok: !!o.ok })) })) },
          path: { title: d.path.title, ends: Object.entries(d.path.ends).map(([id, e]) => ({ id, t: e.h })) },
          need: { q: d.need.q, options: named(d.need.options) },
        } : {}),
      };
    }),
  };
}
