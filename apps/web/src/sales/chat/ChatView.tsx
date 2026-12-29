import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { SalesChatMessage, SalesChatThread, SalesMe } from '@lexdraft/types';
import { errorStatus, errorText } from '../api';
import { Loading, LoadError } from '../components/bits';
import { dayKey, fmtDay, fmtTime } from '../format';
import { useLeadSearch, useSalesViewer } from '../queries';
import { chatApi, messagesOf, refreshChat, useChatMessages, useChatThreads, useMarkRead, useSendChat } from './chatApi';
import {
  badgeText, chatPeople, enterSends, isDesktopKeyboard, keyboardOpen, leadChipLabel, leadFromState, resolveThreadId, roleLabel, threadPreview,
} from './logic';

// Team chat (Phase 2): the team room and two-person chats inside /sales.
// Phones: the list and the conversation are separate screens (back button).
// From 900px: the list and the conversation side by side.

type Lead = { id: string; name: string };

/** "3:05 pm" today, else "Mon, 29 Dec". */
export function shortWhen(iso: string, now = new Date()): string {
  return dayKey(iso) === dayKey(now) ? fmtTime(iso) : fmtDay(iso);
}

/** "Today", "Yesterday", or "Mon, 29 Dec" over a day's messages. */
export function dayLabel(iso: string, now = new Date()): string {
  const k = dayKey(iso);
  if (k === dayKey(now)) return 'Today';
  if (k === dayKey(new Date(now.getTime() - 86_400_000))) return 'Yesterday';
  return fmtDay(iso);
}

const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

// ---- the list ---------------------------------------------------------------

export function ThreadList({ threads, activeId, me }: { threads: SalesChatThread[]; activeId: string | null; me: SalesMe | undefined }) {
  const [picking, setPicking] = useState(false);
  return (
    <section className="sl-chatx-threads" aria-label="Chats">
      <div className="sl-page-head" style={{ marginBottom: 8 }}>
        <h2>Chats</h2>
        <button type="button" className="btn btn-primary" aria-expanded={picking} onClick={() => setPicking((v) => !v)}>
          <Icon name="plus" size={15} /> New chat
        </button>
      </div>
      {picking && me && <NewChatPicker me={me} onClose={() => setPicking(false)} />}
      <ul className="sl-chatx-tlist">
        {threads.map((t) => {
          const badge = badgeText(t.unread);
          return (
            <li key={t.id}>
              <Link to={`/sales/chat/${t.id}`} className="sl-chatx-thread" aria-current={t.id === activeId ? 'page' : undefined}
                data-unread={t.unread > 0 ? 'true' : undefined}
                aria-label={`${t.title}${t.unread > 0 ? `, ${t.unread} unread` : ''}`}>
                <span className="sl-chatx-avatar" data-kind={t.kind} aria-hidden>
                  {t.kind === 'team' ? <Icon name="members" size={18} /> : initial(t.title)}
                </span>
                <span className="sl-chatx-tmain">
                  <span className="sl-chatx-trow">
                    <span className="sl-chatx-tname">{t.title}</span>
                    {t.lastMessage && <span className="sl-chatx-ttime">{shortWhen(t.lastMessage.createdAt)}</span>}
                  </span>
                  <span className="sl-chatx-trow">
                    <span className="sl-chatx-tlast">{threadPreview(t)}</span>
                    {badge && <span className="sl-chatx-badge">{badge}</span>}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Pick a person on the team to chat with. */
export function NewChatPicker({ me, onClose }: { me: Pick<SalesMe, 'id' | 'team'>; onClose: () => void }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const people = chatPeople(me);
  const open = async (userId: string) => {
    setBusy(userId);
    setError(null);
    try {
      const t = await chatApi.direct(userId);
      refreshChat(qc);
      onClose();
      navigate(`/sales/chat/${t.id}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="sl-card sl-chatx-picker" role="group" aria-label="Start a chat with">
      <div className="sl-chatx-picker-head">
        <strong>Start a chat with</strong>
        <button type="button" className="sl-icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={17} /></button>
      </div>
      {people.length === 0 ? <div className="body-sm">Nobody else is on the team yet.</div> : (
        <ul className="sl-chatx-people">
          {people.map((p) => (
            <li key={p.id}>
              <button type="button" className="sl-chatx-person" disabled={!!busy} onClick={() => void open(p.id)}>
                <span className="sl-chatx-avatar" aria-hidden>{initial(p.name)}</span>
                <span className="sl-chatx-tmain">
                  <span className="sl-chatx-tname">{p.name}</span>
                  <span className="sl-chatx-tlast">{roleLabel(p.role)}{p.available ? '' : ' · Away'}</span>
                </span>
                {busy === p.id && <span className="body-xs">Opening…</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!!error && <div className="sl-error" data-tone="danger" role="alert">{errorText(error, 'Could not open the chat.')}</div>}
    </div>
  );
}

// ---- messages ---------------------------------------------------------------

export function MessageList({ messages, kind }: { messages: SalesChatMessage[]; kind: SalesChatThread['kind'] }) {
  if (!messages.length) {
    return <div className="sl-empty">{kind === 'team' ? 'No messages yet. Say hello to the team.' : 'No messages yet. Say hello.'}</div>;
  }
  let lastDay = '';
  return (
    <>
      {messages.map((m, i) => {
        const day = dayKey(m.createdAt);
        const showDay = day !== lastDay;
        lastDay = day;
        const prev = messages[i - 1];
        const showName = !m.mine && (showDay || prev?.authorId !== m.authorId);
        return (
          <div key={m.id} className="sl-chatx-item" data-mine={m.mine ? 'true' : 'false'}>
            {showDay && <div className="sl-chatx-day">{dayLabel(m.createdAt)}</div>}
            <div className="sl-chatx-bubble" data-mine={m.mine ? 'true' : 'false'}>
              {showName && <span className="sl-chatx-author">{m.authorName ?? 'Former member'}</span>}
              {m.lead && (
                <Link className="sl-chatx-lead" to={`/sales/leads/${m.lead.id}`} title={leadChipLabel(m.lead)}>
                  <Icon name="cases" size={14} /><span className="sl-chatx-lead-text">{leadChipLabel(m.lead)}</span>
                </Link>
              )}
              <span className="sl-chatx-body">{m.body}</span>
              <span className="sl-chatx-time">{fmtTime(m.createdAt)}</span>
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Search my deals (the deals search: a rep finds only their own). */
export function DealPicker({ onPick, onClose }: { onPick: (lead: Lead) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const search = useLeadSearch(q);
  const leads = search.data?.leads ?? [];
  const typed = q.trim().length >= 2;
  return (
    <div className="sl-card sl-chatx-picker" role="group" aria-label="Pick a deal">
      <div className="sl-chatx-picker-head">
        <strong>About which deal?</strong>
        <button type="button" className="sl-icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" size={17} /></button>
      </div>
      <input className="input" type="search" autoFocus placeholder="Name, phone or city" aria-label="Search your deals" value={q} onChange={(e) => setQ(e.target.value)} />
      {!typed && <div className="body-xs">Type 2 letters or more.</div>}
      {typed && search.isPending && <div className="body-xs" role="status">Searching…</div>}
      {typed && search.isError && <div className="sl-error" role="alert">{errorText(search.error, 'Could not search.')}</div>}
      {typed && search.isSuccess && leads.length === 0 && <div className="body-xs">No deal found.</div>}
      {typed && leads.length > 0 && (
        <ul className="sl-chatx-people">
          {leads.slice(0, 12).map((l) => (
            <li key={l.id}>
              <button type="button" className="sl-chatx-person" onClick={() => onPick({ id: l.id, name: l.name })}>
                <span className="sl-chatx-tmain">
                  <span className="sl-chatx-tname">{l.name}</span>
                  <span className="sl-chatx-tlast">{[l.city, l.phoneMasked].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Text box and Send. Enter sends on a computer; on a phone Enter is a new line. */
export function ChatComposer({ onSend, initialLead = null, desktop = isDesktopKeyboard() }: {
  onSend: (body: string, lead: Lead | null) => Promise<unknown>; initialLead?: Lead | null; desktop?: boolean;
}) {
  const [text, setText] = useState('');
  const [lead, setLead] = useState<Lead | null>(initialLead);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Grow with the text, up to about six lines.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 160)}px`;
  }, [text]);

  const body = text.trim();
  const tooLong = body.length > 4000;
  const send = async () => {
    if (!body || tooLong || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(body, lead);
      setText('');
      setLead(null);
      box.current?.focus();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void send(); };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (enterSends({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode }, desktop)) {
      e.preventDefault();
      void send();
    }
  };

  return (
    <form className="sl-chatx-composer" onSubmit={submit} aria-label="Write a message">
      {picking && <DealPicker onPick={(l) => { setLead(l); setPicking(false); }} onClose={() => setPicking(false)} />}
      {lead && (
        <div className="sl-chatx-chip">
          <Icon name="cases" size={14} /><span>{leadChipLabel(lead)}</span>
          <button type="button" aria-label="Remove the deal" onClick={() => setLead(null)}><Icon name="close" size={14} /></button>
        </div>
      )}
      <div className="sl-chatx-row">
        <button type="button" className="btn sl-chatx-deal" title="Add a deal to this message" aria-expanded={picking}
          onClick={() => setPicking((v) => !v)}>
          <Icon name="plus" size={14} /> Deal
        </button>
        <textarea ref={box} className="input sl-chatx-input" rows={1} aria-label="Message" placeholder="Write a message"
          value={text} maxLength={4500} enterKeyHint={desktop ? 'send' : 'enter'}
          onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown} />
        <button type="submit" className="btn btn-primary sl-chatx-send" disabled={!body || tooLong || busy}>{busy ? 'Sending…' : 'Send'}</button>
      </div>
      {tooLong && <div className="sl-field-error" role="alert">Too long: {body.length} of 4000 letters.</div>}
      {!!error && <div className="sl-error" data-tone="danger" role="alert">{errorText(error, 'Could not send. Try again.')}</div>}
      {desktop && <div className="body-xs sl-chatx-hint">Enter to send · Shift+Enter for a new line</div>}
    </form>
  );
}

/** One conversation: header, messages (Load older), composer. Marks it read while open and visible. */
export function Conversation({ threadId, thread, initialLead }: { threadId: string; thread: SalesChatThread | undefined; initialLead: Lead | null }) {
  const q = useChatMessages(threadId);
  const send = useSendChat(threadId);
  const { mutate: markRead } = useMarkRead();
  const messages = messagesOf(q.data);
  const newest = messages[messages.length - 1];
  const scroller = useRef<HTMLDivElement>(null);
  const unreadRef = useRef(thread?.unread ?? 0);
  unreadRef.current = thread?.unread ?? 0;
  const newestId = newest?.id;
  const newestMine = newest?.mine;

  // Read while it is open and on screen: at once, on each new message from
  // someone else, and when the page comes back into view.
  useEffect(() => {
    const go = () => {
      if (document.visibilityState !== 'visible') return;
      if (unreadRef.current > 0 || (newestId && !newestMine)) markRead(threadId);
    };
    go();
    document.addEventListener('visibilitychange', go);
    return () => document.removeEventListener('visibilitychange', go);
  }, [threadId, newestId, newestMine, markRead]);

  // Open at the newest message, follow new ones, and stay there when the
  // box changes size (keyboard, composer growing) unless they scrolled up.
  const atBottom = useRef(true);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = true;
    el.scrollTop = el.scrollHeight;
    const raf = requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
    return () => cancelAnimationFrame(raf);
  }, [newestId]);
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const onScroll = () => { atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
    const ro = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    ro.observe(el);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', onScroll); };
  }, []);

  const gone = q.isError && errorStatus(q.error) === 404;
  const title = thread?.title ?? 'Chat';
  const sub = thread?.kind === 'team' ? 'Everyone on the sales team'
    : thread?.other ? `${roleLabel(thread.other.role)}${thread.other.available ? '' : ' · Away'}` : '';

  return (
    <section className="sl-chatx-convo" aria-label={`Chat: ${title}`}>
      <header className="sl-chatx-head">
        <Link to="/sales/chat" className="sl-icon-btn sl-chatx-back" aria-label="Back to chats">
          <Icon name="chevron" size={18} style={{ transform: 'rotate(180deg)' }} />
        </Link>
        <div style={{ minWidth: 0 }}>
          <div className="sl-chatx-tname">{title}</div>
          {sub && <div className="body-xs">{sub}</div>}
        </div>
      </header>
      <div className="sl-chatx-scroll" ref={scroller}>
        {q.isPending && <Loading />}
        {gone && <div className="sl-empty">This chat is not open to you.</div>}
        {q.isError && !gone && <LoadError error={q.error} retry={() => void q.refetch()} />}
        {q.isSuccess && (
          <>
            {q.hasNextPage && (
              <button type="button" className="btn sl-chatx-older" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
                {q.isFetchingNextPage ? 'Loading…' : 'Load older messages'}
              </button>
            )}
            <MessageList messages={messages} kind={thread?.kind ?? 'direct'} />
          </>
        )}
      </div>
      {!gone && <ChatComposer initialLead={initialLead} onSend={(body, lead) => send.mutateAsync(lead ? { body, leadId: lead.id } : { body })} />}
    </section>
  );
}

/**
 * The chat fills the visible screen. Phones shrink only the visual viewport
 * when the keyboard opens, so its height goes into --sl-chat-vh, and
 * data-sl-keyboard hides the bottom tabs while typing.
 */
export function useChatViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    if (!vv) return;
    const update = () => {
      root.style.setProperty('--sl-chat-vh', `${Math.round(vv.height)}px`);
      if (keyboardOpen(vv.height, window.innerHeight)) root.dataset.slKeyboard = 'open';
      else delete root.dataset.slKeyboard;
    };
    update();
    vv.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      root.style.removeProperty('--sl-chat-vh');
      delete root.dataset.slKeyboard;
    };
  }, []);
}

export function ChatView() {
  useChatViewport();
  const { threadId: param = null } = useParams();
  const location = useLocation();
  const me = useSalesViewer();
  const threads = useChatThreads();
  const threadId = resolveThreadId(param, threads.data);
  const thread = threads.data?.find((t) => t.id === threadId);
  const lead = leadFromState(location.state);

  return (
    <div className="sl-chatx" data-open={param ? 'thread' : 'list'}>
      <div className="sl-chatx-side">
        {threads.isPending && <Loading />}
        {threads.isError && <LoadError error={threads.error} retry={() => void threads.refetch()} />}
        {threads.isSuccess && <ThreadList threads={threads.data} activeId={threadId} me={me} />}
      </div>
      <div className="sl-chatx-main">
        {!param && <div className="sl-card sl-empty sl-chatx-none">Pick a chat, or start a new one.</div>}
        {param && threadId && <Conversation key={threadId} threadId={threadId} thread={thread} initialLead={lead} />}
        {param && !threadId && (threads.isPending ? <Loading /> : <div className="sl-card sl-empty">This chat is not open to you.</div>)}
      </div>
    </div>
  );
}
