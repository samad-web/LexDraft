import type { BlogGuideDetail, BlogGuideRow, BlogInboxItem, BlogOverview, BlogStaffMe, BlogTotals, GuideIndex, GuideIndexEntry } from '@lexdraft/types';

// Made-up data for the blog manager tests and screenshots. "Today" is Thursday 7 Jan 2027 in India.

export const NOW = '2027-01-07T12:50:00.000Z';
export const TODAY = '2027-01-07';

export const me: BlogStaffMe = { id: 's1', name: 'Test Manager', email: 'manager@example.test' };

const entry = (slug: string, title: string, published: string, slot?: 'morning' | 'evening', interactive = false): GuideIndexEntry => ({
  slug, title, kind: 'guide', published, updated: published, ...(slot ? { slot } : {}),
  ...(interactive ? {
    check: { title: 'Two questions from a trial', questions: [
      { id: 'q1', q: 'You want to use that line. What comes first?', options: [
        { id: 'q1a', t: 'Keep it for the final hearing and argue it then', ok: false },
        { id: 'q1b', t: 'Read the exact line to the witness and get it recorded', ok: true },
        { id: 'q1c', t: 'Ask the investigating officer to confirm it', ok: false }] },
      { id: 'q2', q: 'The witness denies saying it. Is the contradiction proved now?', options: [
        { id: 'q2a', t: 'Not yet. The investigating officer must confirm it', ok: true },
        { id: 'q2b', t: 'Yes, the police statement speaks for itself', ok: false }] }] },
    path: { title: 'Is your contradiction proved? Follow the path', ends: [
      { id: 'notput', t: 'Not proved' }, { id: 'proved', t: 'Proved' }, { id: 'provedio', t: 'Proved' }, { id: 'notio', t: 'Not proved yet' }] },
    need: { q: 'Which part of this takes most of your time?', options: [
      { id: 'n1', t: 'Finding the differences between the statement and the deposition' },
      { id: 'n2', t: 'Getting copies of all the statements' },
      { id: 'n3', t: 'Remembering what was put to which witness' }] },
  } : {}),
});

export const index: GuideIndex = {
  built: '2027-01-07T04:10:00.000Z',
  target: { morning: 3, evening: 2 },
  guides: [
    entry('police-statements', 'Police statements under Sections 180 and 181 BNSS: how to prove a contradiction', '2026-12-30', undefined, true),
    entry('confession-magistrate', 'Confession before a Magistrate under Section 183 BNSS', '2026-12-31', undefined, true),
    entry('anticipatory-bail', 'Anticipatory bail under Section 482 BNSS', '2027-01-06', 'morning'),
    entry('cheque-bounce', 'Cheque bounce complaint: every date that matters', '2027-01-06', 'morning', true),
    entry('regular-bail', 'Regular bail after the charge sheet', '2027-01-06', 'morning'),
    entry('maintenance', 'Interim maintenance: what the court looks at', '2027-01-06', 'evening'),
    entry('summons-case', 'Summons cases, step by step', '2027-01-07', 'morning'),
    entry('second-appeal', 'Second appeal under Section 100 CPC', '2027-01-07', 'morning'),
    entry('future-guide', 'Not posted yet', '2027-01-08', 'morning'),
  ],
};

export const totals = (t: Partial<BlogTotals> = {}): BlogTotals => ({
  views: 0, visitors: 0, engaged: 0, answers: 0, checksFinished: 0, paths: 0, needs: 0, pdfs: 0, shares: 0, comments: 0, responses: 0, reactions: 0, ...t,
});
const row = (slug: string, t: Partial<BlogTotals>): BlogGuideRow => ({ slug, ...totals(t) });

export const byDay = (days: number): BlogOverview['byDay'] => Array.from({ length: days }, (_, i) => {
  const day = new Date(Date.parse(`${TODAY}T00:00:00Z`) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10);
  const views = 18 + ((i * 7) % 23) + (i % 7 === 3 ? 20 : 0);
  return { day, views, engaged: Math.round(views / 5), answers: Math.round(views / 2.4) };
});

export const overview = (days = 30): BlogOverview => ({
  days,
  totals: totals({ views: 1240, visitors: 810, engaged: 186, answers: 402, checksFinished: 96, paths: 71, needs: 64, pdfs: 38, shares: 12, comments: 9, responses: 5, reactions: 41 }),
  previous: totals({ views: 920, visitors: 640, engaged: 201, answers: 402, checksFinished: 70, paths: 40, needs: 30, pdfs: 0, shares: 3, comments: 4, responses: 0 }),
  byDay: byDay(days),
  guides: [
    row('police-statements', { views: 520, engaged: 96, answers: 210, needs: 40, pdfs: 20, comments: 6, responses: 3, reactions: 27 }),
    row('cheque-bounce', { views: 310, engaged: 54, answers: 120, needs: 24, pdfs: 11, comments: 2, responses: 2, reactions: 27 }),
    row('anticipatory-bail', { views: 240, engaged: 20, answers: 40, pdfs: 7, comments: 1 }),
    row('old-guide-gone', { views: 12, engaged: 1 }),
  ],
  waiting: { comments: 2, responses: 2 },
  reactions: [
    { place: 'check', reaction: 'helpful', readers: 14 }, { place: 'check', reaction: 'confused', readers: 9 },
    { place: 'guide', reaction: 'love', readers: 11 }, { place: 'guide', reaction: 'helpful', readers: 8 }, { place: 'guide', reaction: 'not_helpful', readers: 4 },
  ],
  byGuide: ['cheque-bounce', 'police-statements'].map((slug) => { const { needs, reactions } = detail(slug); return { slug, needs, reactions }; }),
});

export const detail = (slug = 'police-statements', days = 30): BlogGuideDetail => ({
  slug, days,
  totals: totals({ views: 520, visitors: 330, engaged: 96, answers: 210, checksFinished: 48, paths: 31, needs: 40, pdfs: 20, shares: 6, comments: 6, responses: 3 }),
  answers: [
    { q: 'q1', choice: 'q1b', readers: 34, ok: true }, { q: 'q1', choice: 'q1a', readers: 21, ok: false },
    { q: 'q1', choice: 'gone1', readers: 5, ok: false }, { q: 'q2', choice: 'q2b', readers: 30, ok: false }, { q: 'q2', choice: 'q2a', readers: 18, ok: true },
    { q: 'goneQ', choice: 'x1', readers: 4, ok: true },
  ],
  score: [{ right: 0, readers: 9 }, { right: 1, readers: 24 }, { right: 2, readers: 15 }],
  pathEnds: [{ end: 'proved', readers: 8 }, { end: 'provedio', readers: 6 }, { end: 'notio', readers: 15 }, { end: 'oldend', readers: 2 }],
  needs: [{ choice: 'n2', readers: 22 }, { choice: 'n1', readers: 12 }, { choice: 'oldneed', readers: 6 }],
  // The cheque blog is the one readers did not get on with.
  reactions: slug === 'cheque-bounce'
    ? [{ place: 'check', reaction: 'confused', readers: 8 }, { place: 'check', reaction: 'helpful', readers: 5 }, { place: 'guide', reaction: 'not_helpful', readers: 4 }, { place: 'guide', reaction: 'helpful', readers: 3 }]
    : [{ place: 'check', reaction: 'helpful', readers: 9 }, { place: 'check', reaction: 'confused', readers: 1 }, { place: 'guide', reaction: 'love', readers: 11 }, { place: 'guide', reaction: 'helpful', readers: 5 }],
});

const item = (x: Partial<BlogInboxItem> & Pick<BlogInboxItem, 'id'>): BlogInboxItem => ({
  type: 'comment', slug: 'police-statements', name: 'Reader One', body: 'Very useful.', choice: null, status: 'pending', at: '2027-01-07T05:20:00.000Z', replies: [], ...x,
});
export const EVIL = '<img src=x onerror=alert(1)> <a href="https://evil.example/x">click</a> https://evil.example/x';

export const inboxItems: BlogInboxItem[] = [
  item({ id: 'c1', body: 'What if the investigating officer has retired and cannot be found?\n\nCan the statement still be proved?' }),
  item({ id: 'c2', name: 'Reader Two', slug: 'cheque-bounce', body: EVIL, at: '2027-01-06T13:05:00.000Z' }),
  item({ id: 'c3', name: 'Reader Three', status: 'approved', body: 'Please also write about Section 145 of the old Act.', at: '2026-12-31T04:00:00.000Z',
    replies: [{ id: 'r1', body: 'Thank you. That blog goes out next week.', at: '2026-12-31T09:30:00.000Z', by: 'Test Manager' }] }),
  item({ id: 'c4', name: 'Reader Four', status: 'rejected', body: 'Buy cheap watches now' }),
  item({ id: 'p1', type: 'response', name: null, choice: 'n2', body: 'I spend two days getting certified copies. A reminder list for this would help.' }),
  item({ id: 'p3', type: 'response', name: null, slug: 'cheque-bounce', choice: 'confused', body: 'Which date does the month run from, the return memo or the notice?', at: '2027-01-05T08:15:00.000Z' }),
  item({ id: 'p2', type: 'response', name: null, choice: 'oldneed', status: 'approved', body: 'A checklist for each hearing.' }),
];
