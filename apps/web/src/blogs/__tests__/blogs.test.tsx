/** DifAi Blogs manager app (/blogs, build-docs/features/blog-manager.md): sign-in, the end of a session,
 *  inbox actions, ids that are no longer in the index, and the posting table. fetch is mocked with the
 *  shapes of packages/types/src/blog-manager.ts (no network). */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ ui: { showToast: () => undefined, theme: 'light', setTheme: () => undefined, toggleTheme: () => undefined } }));
vi.mock('@/store/ui', () => {
  const useUIStore = (sel: (s: typeof h.ui) => unknown) => sel(h.ui);
  useUIStore.getState = () => h.ui;
  return { useUIStore };
});
// The blog manager must work without the DifAi account: loading either of these is a mistake.
vi.mock('@/store/auth', () => { throw new Error('the blog manager must not load the DifAi auth store'); });
vi.mock('@/lib/api', () => { throw new Error('the blog manager must not load the DifAi api client'); });

import { blogsApi, BlogApiError, blogsKeys as K, errorText, loadGuideIndex, setSignedOutListener } from '../api';
import { BlogsApp } from '../BlogsApp';
import { change, dayKey, fmtDay, fmtWhen, share } from '../format';
import { allNeedRows, blogRows, EARLIER, indexMap, mostUsed, needRows, noteLabel, pathRows, questionRows, reactionRows, scoreRows, sortBlogs, unhappy, unhappyText } from '../names';
import { foldRest, niceTop } from '../parts';
import { postingDays, slotText } from '../posting';
import { forgetSession, ReplyNotSent, runInboxAction } from '../queries';
import { afterSignIn, isBlogsPath, readDays, withDays } from '../routing';
import { BlogDetail } from '../views/BlogDetailView';
import { needALook } from '../views/BlogsListView';
import { InboxCard } from '../views/InboxViews';
import { codeDigits, codeError, LoginView, signInError } from '../views/LoginView';
import { PostingTable } from '../views/PostingView';
import { passwordProblem } from '../views/SetPasswordView';
import { GUIDE_REACTIONS } from '@lexdraft/types';
import { detail, EVIL, inboxItems, index, me, overview, TODAY } from './fixtures';

const fetchMock = vi.fn();
const answer = (status: number, body?: unknown) => Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status }));
const lastCall = () => {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return { url, method: init.method, credentials: init.credentials, body: init.body ? JSON.parse(String(init.body)) : undefined, headers: init.headers as Record<string, string> };
};
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); setSignedOutListener(null); });

const client = (seed: Array<[readonly unknown[], unknown]> = []) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return qc;
};
const render = (ui: ReactNode, at = '/blogs', qc = client()) =>
  renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter></QueryClientProvider>);
const signedIn: Array<[readonly unknown[], unknown]> = [
  [K.me, me], [K.index, index], [K.overview(30), overview(30)],
];

describe('where it sits', () => {
  const web = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8');
  it('App.tsx opens /blogs above the sales redirect, the public pages and every account gate, as one lazy chunk', () => {
    const app = web('src/App.tsx');
    const at = app.indexOf('if (isBlogsPath(location.pathname))');
    expect(at).toBeGreaterThan(0);
    for (const later of ['salesRedirect(location.pathname, user)', 'if (isPublic) {', 'if (user.needsTermsAcceptance', "location.pathname.startsWith('/onboarding')"]) {
      expect(app.indexOf(later), later).toBeGreaterThan(at);
    }
    expect(app).toMatch(/import\('@\/blogs\/BlogsApp'\)/);
  });
  it('nginx gives /blogs the app shell with noindex, before the general app rule; robots.txt blocks it', () => {
    const nginx = web('nginx.conf');
    const block = nginx.match(/location ~ \^\/blogs\(\/\|\$\) \{[\s\S]*?\n {4}\}/)?.[0] ?? '';
    expect(block).toContain('X-Robots-Tag "noindex, nofollow" always');
    expect(block).toContain('try_files /index.html =404');
    expect(nginx.indexOf('^/blogs(/|$)')).toBeLessThan(nginx.indexOf('^/(app|admin'));
    expect(nginx).toMatch(/\^\/\(app\|[^)]*\bblogs\b[^)]*\)\(\/\|\$\)/);
    expect(web('public/robots.txt')).toMatch(/^Disallow: \/blogs\r?$/m);
  });
  it('a guide page whose address starts with "blogs-" is not the app', () => {
    expect(isBlogsPath('/blogs')).toBe(true);
    expect(isBlogsPath('/blogs/login')).toBe(true);
    expect(isBlogsPath('/blogs-for-advocates')).toBe(false);
    expect(isBlogsPath('/blog')).toBe(false);
  });
  it('never puts HTML in the page and keeps nothing in browser storage', () => {
    const dir = resolve(__dirname, '..');
    for (const f of readdirSync(dir, { recursive: true }).map(String).filter((n) => /\.tsx?$/.test(n) && !n.includes('__tests__'))) {
      const src = readFileSync(resolve(dir, f), 'utf8');
      expect(src, f).not.toMatch(/dangerouslySetInnerHTML|innerHTML|localStorage|sessionStorage|document\.cookie|useAuthStore|lib\/api'/);
    }
  });
});

describe('sign-in', () => {
  it('sends email and password, then the code, with the cookie allowed and no token header', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { challengeId: 'ch1', emailHint: 'm***@example.test' }));
    expect(await blogsApi.signIn({ email: 'manager@example.test', password: 'a long password' })).toEqual({ challengeId: 'ch1', emailHint: 'm***@example.test' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/sign-in', method: 'POST', credentials: 'same-origin', body: { email: 'manager@example.test', password: 'a long password' } });
    expect(Object.keys(lastCall().headers).map((k) => k.toLowerCase())).not.toContain('authorization');
    fetchMock.mockReturnValueOnce(answer(204));
    await blogsApi.verify({ challengeId: 'ch1', code: '123456' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/sign-in/verify', body: { challengeId: 'ch1', code: '123456' } });
  });
  it('sets the password with the token from the link', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { ok: true }));
    await blogsApi.setPassword({ token: 't0k', password: 'a long password' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/set-password', body: { token: 't0k', password: 'a long password' } });
    expect(passwordProblem('short')).toContain('at least 12');
    expect(passwordProblem('twelve chars')).toBeNull();
  });
  it('shows the password step, then the code step with the email hint', () => {
    const first = render(<LoginView />, '/blogs/login', client([[K.me, null]]));
    expect(first).toContain('It is not your DifAi account');
    expect(first).toContain('autoComplete="current-password"');
    const second = render(<LoginView initialStep={{ challengeId: 'c', emailHint: 'm***@example.test' }} />, '/blogs/login', client([[K.me, null]]));
    expect(second).toContain('m***@example.test');
    expect(second).toContain('autoComplete="one-time-code"');
    expect(codeDigits(' 12-34 567')).toBe('123456');
  });
  it('explains a wrong password, a locked account and a used-up code in plain words', () => {
    expect(signInError(new BlogApiError(401, null, null))).toBe('Wrong email or password.');
    expect(signInError(new BlogApiError(423, 'locked', null))).toContain('15 minutes');
    expect(signInError(new BlogApiError(429, null, null))).toContain('15 minutes');
    expect(codeError(new BlogApiError(429, null, null))).toContain('Ask for a new code');
    expect(codeError(new BlogApiError(401, null, null))).toContain('wrong or too old');
    expect(errorText(new BlogApiError(400, 'VALIDATION_ERROR', 'Validation failed'), 'x')).toBe('x');
    expect(errorText(new BlogApiError(503, null, 'connect ECONNREFUSED'))).not.toContain('ECONNREFUSED');
  });
  it('goes back to the page the person was on, and nowhere outside /blogs', () => {
    expect(afterSignIn('/blogs/comments?slug=a')).toBe('/blogs/comments?slug=a');
    for (const bad of ['https://evil.example', '//evil.example', '/app/dashboard', '/blogs/login', '/blogsx', undefined, null]) expect(afterSignIn(bad), String(bad)).toBe('/blogs');
  });
});

describe('401 and other failures', () => {
  it('nobody signed in: "who am I" gives null and does not count as an ended session', async () => {
    const ended = vi.fn();
    setSignedOutListener(ended);
    fetchMock.mockImplementation(() => answer(401, { error: 'Sign in first' }));
    expect(await blogsApi.me()).toBeNull();
    await expect(blogsApi.signIn({ email: 'a@example.test', password: 'x' })).rejects.toMatchObject({ status: 401 });
    expect(ended).not.toHaveBeenCalled();
  });
  it('a 401 on any other call ends the session: data is dropped and the login says why', async () => {
    const qc = client([...signedIn, [['cases', 'list'], ['kept']]]);
    setSignedOutListener(() => forgetSession(qc, true));
    fetchMock.mockReturnValueOnce(answer(401, { error: 'Session ended' }));
    await expect(blogsApi.decide('c1', 'approved')).rejects.toMatchObject({ status: 401 });
    expect(qc.getQueryData(K.me)).toBeNull();
    expect(qc.getQueryData(K.overview(30))).toBeUndefined();
    expect(qc.getQueryData(['cases', 'list'])).toEqual(['kept']); // the DifAi app's own data stays
    expect(render(<LoginView />, '/blogs/login', qc)).toContain('Your session ended');
  });
  it('signing out does not say that the session ended', () => {
    const qc = client(signedIn);
    forgetSession(qc, false);
    expect(render(<LoginView />, '/blogs/login', qc)).not.toContain('Your session ended');
  });
  it('a lost connection and a web page instead of data are errors, not empty lists', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(blogsApi.overview(7)).rejects.toMatchObject({ status: 0 });
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('<!doctype html>', { status: 200 })));
    await expect(blogsApi.overview(7)).rejects.toMatchObject({ code: 'bad_answer' });
    fetchMock.mockReturnValueOnce(Promise.resolve(new Response('<!doctype html>', { status: 200 })));
    await expect(loadGuideIndex()).rejects.toMatchObject({ code: 'no_index' });
  });
});

describe('inbox', () => {
  const map = indexMap(index);
  const card = (id: string, replying = false) => render(
    <InboxCard item={inboxItems.find((i) => i.id === id)!} map={map} busy={false} replying={replying} onReplying={() => undefined} onAction={() => undefined} />);

  it('asks for one page of the right list', async () => {
    fetchMock.mockReturnValueOnce(answer(200, { items: [], next: null }));
    await blogsApi.inbox({ type: 'comment', status: 'pending', slug: null, before: '2027-01-01T00:00:00.000Z' });
    expect(lastCall().url).toBe('/api/blog-manager/inbox?type=comment&status=pending&before=2027-01-01T00%3A00%3A00.000Z');
  });
  it('approve, reject, reply and done call the right addresses', async () => {
    fetchMock.mockImplementation(() => answer(204));
    await runInboxAction({ kind: 'approve', id: 'c1' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/comments/c1/decision', body: { status: 'approved' } });
    await runInboxAction({ kind: 'reject', id: 'c1' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/comments/c1/decision', body: { status: 'rejected' } });
    await runInboxAction({ kind: 'done', id: 'p1' });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/responses/p1/done', body: { done: true } });
    await runInboxAction({ kind: 'undone', id: 'p1' });
    expect(lastCall().body).toEqual({ done: false });
    await runInboxAction({ kind: 'reply', id: 'c3', body: '  Thank you. ', approveFirst: false });
    expect(lastCall()).toMatchObject({ url: '/api/blog-manager/comments/c3/reply', body: { body: 'Thank you.' } });
    await runInboxAction({ kind: 'delete', id: 'c1', type: 'comment' });
    expect(lastCall().url).toBe('/api/blog-manager/comments/c1/delete');
    await runInboxAction({ kind: 'delete', id: 'p1', type: 'response' });
    expect(lastCall().url).toBe('/api/blog-manager/responses/p1/delete');
    await runInboxAction({ kind: 'deleteReply', id: 'c3', replyId: 'r1' });
    expect(lastCall().url).toBe('/api/blog-manager/replies/r1/delete');
    expect(fetchMock).toHaveBeenCalledTimes(8);
  });
  it('a reply to a waiting comment approves it first, and says so when only the reply failed', async () => {
    fetchMock.mockReturnValueOnce(answer(204)).mockReturnValueOnce(answer(500, { error: 'x' }));
    await expect(runInboxAction({ kind: 'reply', id: 'c1', body: 'Hello', approveFirst: true })).rejects.toBeInstanceOf(ReplyNotSent);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(['/api/blog-manager/comments/c1/decision', '/api/blog-manager/comments/c1/reply']);
    fetchMock.mockReset();
    fetchMock.mockReturnValueOnce(answer(500, {}));
    await expect(runInboxAction({ kind: 'reply', id: 'c1', body: 'Hello', approveFirst: true })).rejects.toMatchObject({ status: 500 });
    expect(fetchMock).toHaveBeenCalledTimes(1); // not approved: no reply is sent
  });
  it('shows what a reader wrote as text: no tags, no links', () => {
    const html = card('c2');
    expect(html).not.toContain('<img');
    expect(html).not.toMatch(/href="https?:/);
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(EVIL).toContain('https://evil.example/x');
  });
  it('has the right buttons for each state', () => {
    expect(card('c1')).toMatch(/Approve<\/button>[\s\S]*Reply<\/button>[\s\S]*Reject<\/button>/);
    expect(card('c3')).toContain('Take off the blog');
    expect(card('c3')).toContain('written by Test Manager');
    expect(card('c4')).toContain('Approve</button>');
    expect(card('c4')).not.toContain('Reply</button>');
    expect(card('c1', true)).toContain('Approve and send reply');
    expect(card('c3', true)).toContain('Send reply');
    expect(card('p1')).toContain('Getting copies of all the statements');
    expect(card('p1')).toContain('Mark as done');
    expect(card('p2')).toContain(EARLIER);
    expect(card('p2')).toContain('Move back to Waiting');
  });
});

describe('names for the ids', () => {
  const e = index.guides[0]!;
  it('answers: every option with its count, unknown options and questions as earlier wording', () => {
    const q = questionRows(e, detail().answers);
    expect(q.map((x) => [x.label, x.readers])).toEqual([[e.check!.questions[0]!.q, 60], [e.check!.questions[1]!.q, 48], [EARLIER, 4]]);
    expect(q[0]!.rows.map((r) => [r.label, r.n, r.right])).toEqual([
      ['Keep it for the final hearing and argue it then', 21, false], ['Read the exact line to the witness and get it recorded', 34, true],
      ['Ask the investigating officer to confirm it', 0, false], [EARLIER, 5, false]]);
  });
  it('score, path (two endings with the same words are one row) and needs', () => {
    expect(scoreRows(e, detail().score).map((r) => [r.label, r.n])).toEqual([['None right', 9], ['1 right', 24], ['All 2 right', 15]]);
    expect(pathRows(e, detail().pathEnds).map((r) => [r.label, r.n])).toEqual([['Not proved', 0], ['Proved', 14], ['Not proved yet', 15], [EARLIER, 2]]);
    expect(needRows(e, detail().needs).map((r) => r.n)).toEqual([22, 12, 6, 0]);
  });
  it('needs across all blogs: the same words are added up and name their blogs', () => {
    const rows = allNeedRows(indexMap(index), [detail(), detail('cheque-bounce'), detail('old-guide-gone')]);
    expect(rows[0]).toMatchObject({ label: 'Getting copies of all the statements', n: 44 });
    expect(rows[0]!.note).toContain('and 1 more');
    expect(rows.reduce((s, r) => s + r.n, 0)).toBe(120); // nothing is lost
    expect(foldRest(rows, 1).reduce((s, r) => s + r.n, 0)).toBe(120);
  });
  it('names that did not load are not called "Earlier wording": only what needs no names is shown', () => {
    const html = render(<BlogDetail entry={undefined} d={detail()} named={false} />);
    expect(html).not.toContain(EARLIER);
    expect(html).toContain('520');
    expect(html).toContain('Helpful');
    expect(noteLabel(undefined, 'n2', false)).toBeNull();
    expect(noteLabel(undefined, 'confused', false)?.text).toBe('Still confused');
  });
  it('a blog that left the list keeps its numbers under "Earlier wording"', () => {
    const html = render(<BlogDetail entry={undefined} d={detail()} />);
    expect(html).toContain(EARLIER);
    expect(html).not.toContain('q1b');
  });
  it('blogs: one row for each, zeros included, sorted; a blog that left the list keeps its address', () => {
    const rows = blogRows(index, overview().guides);
    expect(rows).toHaveLength(index.guides.length + 1);
    expect(rows.find((r) => r.slug === 'old-guide-gone')).toMatchObject({ title: 'old-guide-gone', published: '' });
    expect(sortBlogs(rows, 'pdfs', 'desc')[0]!.slug).toBe('police-statements');
    expect(sortBlogs(rows, 'title', 'asc')[0]!.slug).toBe('anticipatory-bail');
    expect(mostUsed(rows, 5).map((r) => r.slug)).toEqual(['police-statements', 'cheque-bounce', 'anticipatory-bail', 'old-guide-gone']);
  });
  it('the overview needs one call: needs and unhappy blogs come with it', () => {
    const html = render(<BlogsApp />, '/blogs', client(signedIn));
    expect(html).toContain('Getting copies of all the statements');
    expect(render(<BlogsApp />, '/blogs/list', client(signedIn))).toContain('1 blog needs a look');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('reactions', () => {
  const one = (confused: number, notHelpful: number, helpful: number) => [
    { place: 'check' as const, reaction: 'confused' as const, readers: confused }, { place: 'guide' as const, reaction: 'not_helpful' as const, readers: notHelpful },
    { place: 'guide' as const, reaction: 'helpful' as const, readers: helpful }];
  it('lists the four reactions in order, zeros too, for one place or both added up', () => {
    expect(reactionRows(overview().reactions).map((r) => [r.label, r.n])).toEqual([['Loved it', 11], ['Helpful', 22], ['Still confused', 9], ['Not helpful', 4]]);
    expect(reactionRows(overview().reactions, 'check').map((r) => r.n)).toEqual([0, 14, 9, 0]);
    expect(reactionRows([]).map((r) => r.emoji)).toEqual(GUIDE_REACTIONS.map((r) => r.emoji));
  });
  it('marks a blog only when enough readers are unhappy, and says it in words', () => {
    expect(unhappy(one(1, 1, 0))).toBeNull(); // two people are not "many"
    expect(unhappy(one(3, 0, 20))).toBeNull(); // most were happy
    expect(unhappyText(unhappy(one(3, 2, 7))!)).toBe('5 of 12 reactions: 3 Still confused, 2 Not helpful');
    expect(unhappyText(unhappy(one(0, 3, 0))!)).toBe('3 of 3 reactions: 3 Not helpful');
    expect([...needALook([detail(), detail('cheque-bounce')]).keys()]).toEqual(['cheque-bounce']);
  });
  it('a blog shows both places apart; the emoji is hidden from screen readers and the word is there', () => {
    const html = render(<BlogDetail entry={index.guides[3]} d={detail('cheque-bounce')} />);
    expect(html).toContain('After the test');
    expect(html).toContain('End of the blog');
    expect(html).toContain('12 of 20 reactions: 8 Still confused, 4 Not helpful');
    expect(html).toMatch(/<span class="bm-emoji" aria-hidden="true">🤔<\/span><span>Still confused/u);
  });
  it('a private note opened from a reaction shows that reaction, not "Earlier wording"', () => {
    expect(noteLabel(index.guides[0], 'confused')).toMatchObject({ intro: 'They pressed', text: 'Still confused' });
    expect(noteLabel(undefined, 'not_helpful')).toMatchObject({ text: 'Not helpful' });
    expect(noteLabel(index.guides[0], 'n2')?.text).toBe('Getting copies of all the statements');
    expect(noteLabel(index.guides[0], 'gone')?.text).toBe(EARLIER);
    expect(noteLabel(index.guides[0], null)).toBeNull();
  });
  it('works with an answer from before the reactions existed', () => {
    const { reactions: _r, ...old } = detail();
    expect(render(<BlogDetail entry={index.guides[0]} d={old as ReturnType<typeof detail>} />)).toContain('Nobody pressed a reaction');
  });
});

describe('posting', () => {
  const days = postingDays(index, TODAY);
  const at = (d: string) => days.find((x) => x.day === d)!;
  it('has a row for every day, newest first, and leaves out what is not posted yet', () => {
    expect(days.map((d) => d.day)).toEqual(['2027-01-07', '2027-01-06', '2027-01-05', '2027-01-04', '2027-01-03', '2027-01-02', '2027-01-01', '2026-12-31', '2026-12-30']);
    expect(days.flatMap((d) => d.guides.map((g) => g.slug))).not.toContain('future-guide');
  });
  it('counts morning and evening against the target; older days have only the total; Sunday is off', () => {
    expect(at('2027-01-06')).toMatchObject({ slots: true, morning: 3, evening: 1, total: 4 });
    expect(slotText(3, 3, at('2027-01-06'))).toBe('3 of 3');
    expect(slotText(1, 2, at('2027-01-06'))).toBe('1 of 2 (1 short)');
    expect(slotText(2, 3, at(TODAY))).toBe('2 of 3 so far');
    expect(at('2026-12-31')).toMatchObject({ slots: false, total: 1, unknown: 0 });
    expect(at('2027-01-03')).toMatchObject({ sunday: true, total: 0 });
    const html = render(<PostingTable days={days} target={index.target} />);
    expect(html).toContain('Day off');
    expect(html).toContain('href="/anticipatory-bail"');
    expect(html).toContain('6 Jan 2027');
    expect(html.split('31 Dec 2026')[1]!.split('30 Dec 2026')[0]).not.toContain('Morning');
  });
  it('a post without the field on a newer day is counted as "time not known"', () => {
    const d = postingDays({ ...index, guides: [{ slug: 'x-y-z', title: 'X', kind: 'guide', published: '2027-01-05', updated: '2027-01-05' }] }, TODAY).find((x) => x.day === '2027-01-05')!;
    expect(d).toMatchObject({ unknown: 1, total: 1 });
  });
});

describe('words, dates and pages', () => {
  it('dates are Indian and read "31 Dec 2026"', () => {
    expect(fmtDay('2026-12-31')).toBe('31 Dec 2026');
    expect(dayKey('2026-12-31T19:00:00.000Z')).toBe('2027-01-01'); // half past midnight in India
    expect(fmtWhen('2026-12-31T12:50:00.000Z')).toBe('31 Dec 2026, 6:20 pm');
    expect(fmtWhen('2026-12-31T18:35:00.000Z')).toBe('1 Jan 2027, 12:05 am');
    expect(fmtDay('nonsense')).toBe('Date not known');
  });
  it('changes and shares are words and numbers', () => {
    expect(change(1240, 920)).toEqual({ dir: 'up', text: 'Up 35% from 920' });
    expect(change(186, 201)).toEqual({ dir: 'down', text: 'Down 7% from 201' });
    expect(change(5, 0)).toEqual({ dir: 'up', text: 'None before' });
    expect(change(4, 4).dir).toBe('same');
    expect([share(1, 3), share(0, 0), share(1, 500)]).toEqual(['33%', '0%', 'under 1%']);
    expect([niceTop(64), niceTop(3), niceTop(0), niceTop(1000)]).toEqual([80, 3, 1, 1000]);
    expect([readDays('7'), readDays('90'), readDays('x'), withDays('/blogs', 30), withDays('/blogs', 7)]).toEqual([7, 90, 30, '/blogs', '/blogs?days=7']);
  });
  it('the overview shows the numbers, the changes, what waits and what takes their time', () => {
    const html = render(<BlogsApp />, '/blogs', client(signedIn));
    for (const t of ['1,240', 'Up 35% from 920', 'comments to approve', 'private notes to read', 'How readers feel', 'Still confused', '20%', 'What takes most of their time', 'Getting copies of all the statements', 'Highest: ', 'Most used blogs']) expect(html, t).toContain(t);
    expect(html).toContain('aria-label="Comments, 2 waiting"');
  });
  it('the blogs page has a sortable table with every blog', () => {
    const html = render(<BlogsApp />, '/blogs/list', client(signedIn));
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('href="/blogs/list/cheque-bounce"');
    expect(html).toContain('1 blog needs a look');
    expect(html).toMatch(/<button type="button">Reactions/);
  });
});
