/** Team chat in /sales (Phase 2): the thread list, the Enter rule, the Chat
 *  badge, the deal chip and link, "Ask about this deal", the toast rule and
 *  the live events. The API is mocked at the app's api helper (no network). */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SalesChatMessage, SalesChatPage, SalesChatThread } from '@lexdraft/types';
import { me } from '../../__tests__/fixtures';

const h = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  ui: { showToast: () => undefined },
  auth: { user: null as Record<string, unknown> | null, token: null as string | null, actAs: null },
}));
vi.mock('@/lib/api', () => ({ api: h.api, apiClient: { defaults: { baseURL: '' } } }));
vi.mock('@/store/ui', () => {
  const useUIStore = (sel: (s: typeof h.ui) => unknown) => sel(h.ui);
  useUIStore.getState = () => h.ui;
  return { useUIStore };
});
vi.mock('@/store/auth', () => {
  const useAuthStore = (sel: (s: typeof h.auth) => unknown) => sel(h.auth);
  useAuthStore.getState = () => h.auth;
  return { useAuthStore };
});

import { salesTeamKeys } from '../../api';
import { SalesTabs } from '../../SalesShell';
import { tabBadge, tabsFor } from '../../routing';
import { handleSalesEvent } from '../../stream';
import { appendMessage, chatKeys, messagesOf } from '../chatApi';
import { ChatComposer, ChatView, MessageList, ThreadList } from '../ChatView';
import {
  askTarget, badgeText, chatPage, keyboardOpen, chatPathThread, chatPeople, chatToast, enterSends, isOpenThread, leadChipLabel, leadFromState, resolveThreadId, threadPreview,
} from '../logic';

const client = (seed: Array<[readonly unknown[], unknown]> = []) => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return qc;
};
const render = (ui: ReactNode, { at = '/sales/chat', qc = client() }: { at?: string; qc?: QueryClient } = {}) =>
  renderToStaticMarkup(<QueryClientProvider client={qc}><MemoryRouter initialEntries={[at]}>{ui}</MemoryRouter></QueryClientProvider>);

const team = (over: Partial<SalesChatThread> = {}): SalesChatThread => ({
  id: 't-team', kind: 'team', title: 'Team', other: null,
  lastMessage: { body: 'Good morning all', authorName: 'Meena Manager', createdAt: '2026-12-30T04:00:00Z', mine: false }, unread: 2, ...over,
});
const dm = (over: Partial<SalesChatThread> = {}): SalesChatThread => ({
  id: 't-dm', kind: 'direct', title: 'Meena', other: { id: 'u-mgr', name: 'Meena', role: 'manager', available: true },
  lastMessage: { body: 'Call Ramesh at 4', authorName: 'Priya', createdAt: '2026-12-30T05:00:00Z', mine: true }, unread: 0, ...over,
});
const msg = (over: Partial<SalesChatMessage> = {}): SalesChatMessage => ({
  id: 'c1', threadId: 't-dm', authorId: 'u-mgr', authorName: 'Meena', mine: false, body: 'How did the visit go?', lead: null,
  createdAt: '2026-12-30T05:00:00Z', ...over,
});
const pages = (...p: SalesChatPage[]): InfiniteData<SalesChatPage> => ({ pages: p, pageParams: p.map((_, i) => (i ? `c${i}` : null)) });

beforeEach(() => { for (const f of Object.values(h.api)) f.mockReset(); });

describe('the thread list', () => {
  it('shows Team first, then people, with unread badges and the last message', () => {
    const html = render(<ThreadList threads={[team(), dm(), dm({ id: 't-3', title: 'Karthik', unread: 140, lastMessage: null })]} activeId="t-dm" me={me('rep')} />);
    expect(html.indexOf('Team')).toBeLessThan(html.indexOf('Meena'));
    expect(html).toContain('href="/sales/chat/t-team"');
    expect(html).toMatch(/<a class="sl-chatx-thread" aria-current="page"[^>]*href="\/sales\/chat\/t-dm"/);
    expect(html).toContain('aria-label="Team, 2 unread"');
    expect(html).toContain('<span class="sl-chatx-badge">2</span>');
    expect(html).toContain('<span class="sl-chatx-badge">99+</span>');
    expect(html).toContain('Meena: Good morning all');
    expect(html).toContain('You: Call Ramesh at 4');
    expect(html).toContain('No messages yet');
    expect(html).toContain('New chat');
  });

  it('previews: "You:", the author in the team room, nothing extra in a direct chat', () => {
    expect(threadPreview(team())).toBe('Meena: Good morning all');
    expect(threadPreview(dm())).toBe('You: Call Ramesh at 4');
    expect(threadPreview(dm({ lastMessage: { body: 'Line one\nline two', authorName: 'Meena', createdAt: '2026-12-30T05:00:00Z', mine: false } }))).toBe('Line one line two');
    expect(threadPreview(team({ lastMessage: null }))).toBe('Everyone on the sales team');
  });

  it('the new chat picker lists the team without me', () => {
    expect(chatPeople(me('rep')).map((p) => p.id)).toEqual(['u-rep2', 'u-mgr']);
  });

  it('phones show the list or the conversation; /sales/chat/team opens the team room', () => {
    const qc = client([[chatKeys.threads, [team(), dm()]], [chatKeys.messages('t-team'), pages({ messages: [msg({ threadId: 't-team' })], nextBefore: null })]]);
    const routes = <Routes><Route path="/sales/chat" element={<ChatView />} /><Route path="/sales/chat/:threadId" element={<ChatView />} /></Routes>;
    const list = render(routes, { qc });
    expect(list).toContain('data-open="list"');
    expect(list).toContain('Pick a chat, or start a new one.');
    const open = render(routes, { qc, at: '/sales/chat/team' });
    expect(open).toContain('data-open="thread"');
    expect(open).toContain('aria-label="Back to chats"');
    expect(open).toContain('Everyone on the sales team');
    expect(open).toContain('How did the visit go?');
    expect(resolveThreadId('team', [dm(), team()])).toBe('t-team');
    expect(resolveThreadId('t-dm', undefined)).toBe('t-dm');
    expect(resolveThreadId(null, [team()])).toBeNull();
  });

  it('"Load older" shows only when there are older messages', () => {
    const routes = <Routes><Route path="/sales/chat/:threadId" element={<ChatView />} /></Routes>;
    const more = client([[chatKeys.threads, [team(), dm()]], [chatKeys.messages('t-dm'), pages({ messages: [msg()], nextBefore: '2026-12-29T00:00:00.000000Z' })]]);
    expect(render(routes, { qc: more, at: '/sales/chat/t-dm' })).toContain('Load older messages');
    const none = client([[chatKeys.threads, [team(), dm()]], [chatKeys.messages('t-dm'), pages({ messages: [msg()], nextBefore: null })]]);
    expect(render(routes, { qc: none, at: '/sales/chat/t-dm' })).not.toContain('Load older messages');
  });
});

describe('the composer', () => {
  it('Enter sends on a computer; Shift+Enter is a new line; on a phone Enter is always a new line', () => {
    expect(enterSends({ key: 'Enter', shiftKey: false }, true)).toBe(true);
    expect(enterSends({ key: 'Enter', shiftKey: true }, true)).toBe(false);
    expect(enterSends({ key: 'Enter', shiftKey: false }, false)).toBe(false);
    expect(enterSends({ key: 'a', shiftKey: false }, true)).toBe(false);
    // An Indian-language keyboard still composing a word.
    expect(enterSends({ key: 'Enter', shiftKey: false, isComposing: true }, true)).toBe(false);
    expect(enterSends({ key: 'Enter', shiftKey: false, keyCode: 229 }, true)).toBe(false);
  });

  it('shows the hint only on a computer, and the deal chip with a remove button', () => {
    const desk = render(<ChatComposer onSend={async () => undefined} desktop initialLead={{ id: 'l1', name: 'Advocate Ramesh' }} />);
    expect(desk).toContain('Enter to send');
    expect(desk).toContain('About: Advocate Ramesh');
    expect(desk).toContain('aria-label="Remove the deal"');
    // "+ Deal" has visible text and is not styled like Send.
    expect(desk).toMatch(/<button type="button" class="btn sl-chatx-deal"[^>]*>.*?<\/svg> Deal<\/button>/);
    expect(desk).toContain('class="btn btn-primary sl-chatx-send"');
    expect(desk).not.toContain('name="leads"');
    expect(desk).toMatch(/enterkeyhint="send"/i);
    const phone = render(<ChatComposer onSend={async () => undefined} desktop={false} />);
    expect(phone).not.toContain('Enter to send');
    expect(phone).not.toContain('About: ');
    expect(phone).toMatch(/enterkeyhint="enter"/i);
    expect(leadChipLabel({ name: 'Advocate Divya' })).toBe('About: Advocate Divya');
  });
});

describe('messages and the deal link', () => {
  it('links the deal only when the server sent it; names show for others, not for me', () => {
    const html = render(<MessageList kind="team" messages={[
      msg({ id: 'a', lead: { id: 'l1', name: 'Advocate Ramesh' } }),
      msg({ id: 'b', body: 'A deal I cannot see', lead: null, authorId: 'u-rep2', authorName: 'Karthik' }),
      msg({ id: 'c', body: 'Mine', mine: true, authorId: 'u-rep', authorName: 'Priya' }),
      msg({ id: 'd', body: 'Old message', authorId: null, authorName: null }),
    ]} />);
    expect(html).toContain('href="/sales/leads/l1"');
    expect(html).toContain('About: Advocate Ramesh');
    expect(html.match(/class="sl-chatx-lead"/g)).toHaveLength(1);
    // The icon stays and the name sits in its own span, so a long name ends in "…".
    expect(html).toMatch(/class="sl-chatx-lead"[^>]*><svg[^>]*>.*?<\/svg><span class="sl-chatx-lead-text">About: Advocate Ramesh<\/span><\/a>/);
    expect(html).toContain('Karthik');
    expect(html).not.toContain('>Priya<');
    expect(html).toContain('Former member');
    expect(html).toContain('data-mine="true"');
  });

  it('pages join oldest first, each message once; a sent message goes at the end', () => {
    const data = pages(
      { messages: [msg({ id: 'm3', createdAt: '2026-12-30T05:03:00Z' }), msg({ id: 'm4', createdAt: '2026-12-30T05:04:00Z' })], nextBefore: 'x' },
      { messages: [msg({ id: 'm1', createdAt: '2026-12-30T05:01:00Z' }), msg({ id: 'm3', createdAt: '2026-12-30T05:03:00Z' })], nextBefore: null },
    );
    expect(messagesOf(data).map((m) => m.id)).toEqual(['m1', 'm3', 'm4']);
    const qc = client([[chatKeys.messages('t-dm'), data]]);
    appendMessage(qc, msg({ id: 'm5', createdAt: '2026-12-30T05:05:00Z', mine: true }));
    appendMessage(qc, msg({ id: 'm5', createdAt: '2026-12-30T05:05:00Z', mine: true }));
    expect(messagesOf(qc.getQueryData(chatKeys.messages('t-dm'))).map((m) => m.id)).toEqual(['m1', 'm3', 'm4', 'm5']);
  });
});

describe('the Chat badge', () => {
  it('shows the unread count on the Chat tab only', () => {
    const chat = tabsFor('rep').find((t) => t.to === '/sales/chat')!;
    const today = tabsFor('rep').find((t) => t.to === '/sales')!;
    expect(tabBadge(chat, { chat: 3 })).toBe('3');
    expect(tabBadge(chat, { chat: 0 })).toBe('');
    expect(tabBadge(chat, { chat: 250 })).toBe('99+');
    expect(tabBadge(today, { chat: 3 })).toBe('');
    expect(badgeText(undefined)).toBe('');

    const html = render(<SalesTabs me={me('rep')} pathname="/sales" chatUnread={4} />, { at: '/sales' });
    expect(html).toContain('aria-label="Chat, 4 unread"');
    expect(html).toContain('<span class="sl-tab-badge" aria-hidden="true">4</span>');
    expect(render(<SalesTabs me={me('rep')} pathname="/sales" chatUnread={0} />, { at: '/sales' })).not.toContain('sl-tab-badge');
  });
});

describe('"Ask about this deal"', () => {
  it('a rep asks the first manager; with no manager, the team room; a manager uses the team room', () => {
    expect(askTarget(me('rep'))).toEqual({ kind: 'direct', userId: 'u-mgr' });
    expect(askTarget(me('rep', { team: [{ id: 'u-rep', name: 'Priya', role: 'rep', available: true }] }))).toEqual({ kind: 'team' });
    expect(askTarget(me('manager', { id: 'u-mgr' }))).toEqual({ kind: 'team' });
    expect(askTarget(me('owner', { id: 'u-own' }))).toEqual({ kind: 'team' });
    expect(leadFromState({ lead: { id: 'l1', name: 'Advocate Ramesh' } })).toEqual({ id: 'l1', name: 'Advocate Ramesh' });
    expect(leadFromState(null)).toBeNull();
    expect(leadFromState({ lead: { id: 5 } })).toBeNull();
  });

  it('is on the lead page header', () => {
    const src = readFileSync(resolve(__dirname, '../../views/LeadView.tsx'), 'utf8');
    expect(src).toContain('<AskAboutDeal lead={lead} me={me} />');
  });
});

describe('toasts and live events', () => {
  it('toasts a new message from someone else unless that chat is open on screen', () => {
    const t = dm({ unread: 1, lastMessage: { body: 'Call me', authorName: 'Meena', createdAt: '2026-12-30T05:00:00Z', mine: false } });
    expect(chatToast(t, '/sales', true)).toEqual({ text: 'Meena: Call me', path: '/sales/chat/t-dm' });
    expect(chatToast(t, '/sales/chat/t-dm', true)).toBeNull();
    expect(chatToast(t, '/sales/chat/t-dm', false)).not.toBeNull();
    expect(chatToast(dm(), '/sales', true)).toBeNull(); // my own message (other device)
    expect(chatToast(undefined, '/sales', true)).toBeNull();
    expect(chatToast(team(), '/sales/chat/team', true)).toBeNull();
    expect(chatToast(team(), '/sales/deals', true)!.text).toBe('Meena Manager (Team): Good morning all');
    expect(chatPathThread('/sales/chat/t-dm')).toBe('t-dm');
    expect(chatPathThread('/sales/chat')).toBeNull();
    expect(isOpenThread('/sales/chat/team', team())).toBe(true);
  });

  it('chat.message refreshes the list, the badge and that thread, and hands the event on; chat.read refreshes the badge', () => {
    const qc = client([
      [chatKeys.threads, [team()]], [chatKeys.unread, { total: 2 }], [chatKeys.messages('t-team'), pages({ messages: [], nextBefore: null })],
      [chatKeys.messages('t-dm'), pages({ messages: [], nextBefore: null })],
    ]);
    const onChat = vi.fn();
    handleSalesEvent(qc, { type: 'chat.message', threadId: 't-team', messageId: 'c9' }, { onAlert: () => undefined, onChat });
    expect(qc.getQueryState(chatKeys.threads)!.isInvalidated).toBe(true);
    expect(qc.getQueryState(chatKeys.unread)!.isInvalidated).toBe(true);
    expect(qc.getQueryState(chatKeys.messages('t-team'))!.isInvalidated).toBe(true);
    expect(qc.getQueryState(chatKeys.messages('t-dm'))!.isInvalidated).toBe(false);
    expect(onChat).toHaveBeenCalledWith({ threadId: 't-team', messageId: 'c9' });
    // Keys sit under the sales root, so a reconnect refresh covers them.
    expect(chatKeys.threads.slice(0, 1)).toEqual([...salesTeamKeys.root]);

    const qc2 = client([[chatKeys.threads, [team()]], [chatKeys.unread, { total: 2 }]]);
    handleSalesEvent(qc2, { type: 'chat.read', threadId: 't-team' }, { onAlert: () => undefined });
    expect(qc2.getQueryState(chatKeys.unread)!.isInvalidated).toBe(true);
  });
});

describe('phone layout', () => {
  it('has the chat styles: two panes from 900px, back button hidden there, 44px targets', () => {
    const css = readFileSync(resolve(__dirname, '../../sales-team.css'), 'utf8');
    const chat = css.slice(css.indexOf('/* Team chat (Phase 2'));
    expect(chat).toMatch(/\.sl-chatx\[data-open='thread'\] \.sl-chatx-side \{ display: none; \}/);
    expect(chat).toMatch(/@media \(min-width: 900px\) \{[^@]*grid-template-columns: minmax\(260px, 340px\) minmax\(0, 1fr\)/);
    expect(chat).toMatch(/\.sl-chatx-back \{ display: none; \}/);
    expect(chat).toMatch(/\.sl-chatx-input \{[^}]*min-height: 44px/);
    expect(chat).toMatch(/\.sl-chatx-chip button \{[^}]*width: 44px/);
    expect(chat).toMatch(/\.sl-chatx-body \{[^}]*overflow-wrap: anywhere/);
    // Long deal names: ellipsis on the text, the icon never shrinks away.
    expect(chat).toMatch(/\.sl-chatx-lead-text \{[^}]*min-width: 0;[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap/);
    expect(chat).toMatch(/\.sl-chatx-lead svg, \.sl-chatx-chip svg \{ flex: none; \}/);
  });

  it('a chat page fills the visible screen: composer above the tabs, the list scrolls inside, no fixed 100vh on the chat', () => {
    const css = readFileSync(resolve(__dirname, '../../sales-team.css'), 'utf8');
    const chat = css.slice(css.indexOf('/* Team chat (Phase 2'), css.indexOf('/* numbers */'));
    expect(chat).toMatch(/\.sl-app\[data-page='chat'\] \.sl-layout \{[^}]*height: var\(--sl-chat-vh, 100dvh\);[^}]*overflow: hidden/);
    expect(chat).toMatch(/\.sl-app\[data-page='chat'\] \.sl-main \{[^}]*padding-bottom: calc\(64px \+ env\(safe-area-inset-bottom\)\)/);
    expect(chat).toMatch(/\.sl-app\[data-page='chat'\] \.sl-main > \.sl-chatx \{ flex: 1 1 0; min-height: 0; \}/);
    expect(chat).toMatch(/\.sl-chatx-convo \{[^}]*flex: 1 1 0;[^}]*min-height: 0/);
    expect(chat).toMatch(/\.sl-chatx-scroll \{[^}]*flex: 1; min-height: 0; overflow-y: auto/);
    expect(chat).toMatch(/\.sl-chatx-composer \{ flex: none;/);
    expect(chat).toMatch(/html\[data-sl-keyboard='open'\] \.sl-app\[data-page='chat'\] \.sl-tabs \{ display: none; \}/);
    expect(chat).not.toMatch(/\.sl-chatx-convo \{[^}]*100vh/);
    expect(chatPage('/sales/chat')).toBe(true);
    expect(chatPage('/sales/chat/t-dm')).toBe(true);
    expect(chatPage('/sales/chatter')).toBe(false);
    expect(chatPage('/sales/deals')).toBe(false);
    expect(keyboardOpen(400, 780)).toBe(true);
    expect(keyboardOpen(740, 780)).toBe(false);
  });
});
