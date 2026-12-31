import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { BlogCommentStatus, BlogInboxItem } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorStatus, errorText, type InboxType } from '../api';
import { fmtWhen } from '../format';
import { blogTitle, indexMap, noteLabel, type IndexMap } from '../names';
import { Empty, LiveLink, LoadError, Loading, NamesMissing, ReaderText, Segmented } from '../parts';
import { ReplyNotSent, useGuideIndex, useInbox, useInboxAction, type InboxAction } from '../queries';

export const REPLY_MAX = 1500;
const STATUS: Record<InboxType, Array<{ value: BlogCommentStatus; label: string }>> = {
  comment: [{ value: 'pending', label: 'Waiting' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }],
  response: [{ value: 'pending', label: 'Waiting' }, { value: 'approved', label: 'Done' }],
};
const EMPTY: Record<InboxType, Record<BlogCommentStatus, [string, string]>> = {
  comment: {
    pending: ['No comments are waiting', 'When a reader writes a comment, you decide here if it shows on the blog.'],
    approved: ['No approved comments yet', 'Comments you approve show on the blog and in this list.'],
    rejected: ['No rejected comments', 'Comments you reject never show on the blog.'],
  },
  response: {
    pending: ['No private notes are waiting', 'When a reader tells DifAi what they need, the note comes here. Only you see it.'],
    approved: ['Nothing is marked as done yet', 'Notes you mark as done move here.'],
    rejected: ['Nothing here', ''],
  },
};

/** Replies being written, kept while the app is open, so an ended session does not lose the text. */
const drafts = new Map<string, string>();

function ReplyForm({ item, busy, onSend, onCancel }: { item: BlogInboxItem; busy: boolean; onSend: (body: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(() => drafts.get(item.id) ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const first = item.status === 'pending';
  const submit = (e: FormEvent) => { e.preventDefault(); if (text.trim() && !busy) onSend(text); };
  return (
    <form className="bm-reply-form" onSubmit={submit}>
      <div className="bm-field">
        <label htmlFor={`reply-${item.id}`}>Your reply</label>
        <span className="bm-hint" id={`reply-${item.id}-hint`}>{first ? 'This approves the comment. Both show on the blog, your reply as “DifAi”.' : 'It shows on the blog as “DifAi”, for everyone.'}</span>
        <textarea ref={ref} id={`reply-${item.id}`} className="input" rows={4} maxLength={REPLY_MAX} aria-describedby={`reply-${item.id}-hint`}
          value={text} onChange={(e) => { setText(e.target.value); drafts.set(item.id, e.target.value); }} />
        {text.length > REPLY_MAX - 200 && <span className="bm-hint">{REPLY_MAX - text.length} characters left</span>}
      </div>
      <div className="bm-actions">
        <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>{busy ? 'Sending…' : first ? 'Approve and send reply' : 'Send reply'}</button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

/** Deleting cannot be undone, so it asks once, in place. The focus goes to "Keep it": a held Enter key must not delete. */
function DeleteButton({ label, ask, busy, onYes }: { label: string; ask: string; busy: boolean; onYes: () => void }) {
  const [step, setStep] = useState<'idle' | 'sure' | 'kept'>('idle');
  if (step !== 'sure') return <button key="ask" type="button" className="btn" autoFocus={step === 'kept'} disabled={busy} onClick={() => setStep('sure')}>{label}</button>;
  return (
    <span className="bm-sure" role="group" aria-label={ask}>
      <span>{ask}</span>
      <button type="button" className="btn btn-primary" disabled={busy} onClick={onYes}>Yes, delete</button>
      <button type="button" className="btn" autoFocus disabled={busy} onClick={() => setStep('kept')}>Keep it</button>
    </span>
  );
}

export function InboxCard({ item, map, busy, replying, onReplying, onAction }: {
  item: BlogInboxItem; map: IndexMap; busy: boolean; replying: boolean; onReplying: (open: boolean) => void; onAction: (a: InboxAction) => void;
}) {
  const note = noteLabel(map.get(item.slug), item.choice, map.size > 0);
  const { id } = item;
  return (
    <article className="bm-card bm-item" aria-label={item.type === 'comment' ? `Comment by ${item.name ?? 'a reader'}` : 'Private note'}>
      <header>
        <strong dir="auto">{item.type === 'comment' ? item.name ?? 'No name' : 'Private note from a reader'}</strong>
        <time dateTime={item.at}>{fmtWhen(item.at)}</time>
      </header>
      <div className="bm-on"><LiveLink slug={item.slug}>{blogTitle(map, item.slug)}</LiveLink></div>
      {note && <div className="bm-on">{note.intro} {note.emoji && <span className="bm-emoji" aria-hidden>{note.emoji} </span>}<strong>{note.text}</strong></div>}
      <ReaderText text={item.body} />
      {item.replies.length > 0 && (
        <ul className="bm-replies" aria-label="Replies">
          {item.replies.map((r) => <li key={r.id}><div><strong>DifAi</strong> <span>written by {r.by}, {fmtWhen(r.at)}</span></div><ReaderText text={r.body} />
            <DeleteButton label="Delete this reply" ask="Delete this reply for ever?" busy={busy} onYes={() => onAction({ kind: 'deleteReply', id, replyId: r.id })} /></li>)}
        </ul>
      )}
      {replying
        ? <ReplyForm item={item} busy={busy} onCancel={() => onReplying(false)} onSend={(body) => onAction({ kind: 'reply', id, body, approveFirst: item.status === 'pending' })} />
        : (
          <div className="bm-actions">
            {item.type === 'response' ? (
              item.status === 'pending'
                ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onAction({ kind: 'done', id })}>Mark as done</button>
                : <button type="button" className="btn" disabled={busy} onClick={() => onAction({ kind: 'undone', id })}>Move back to Waiting</button>
            ) : (
              <>
                {item.status !== 'approved' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onAction({ kind: 'approve', id })}>Approve</button>}
                {item.status !== 'rejected' && <button type="button" className="btn" disabled={busy} onClick={() => onReplying(true)}>Reply</button>}
                {item.status !== 'rejected' && <button type="button" className="btn" disabled={busy} onClick={() => onAction({ kind: 'reject', id })}>{item.status === 'approved' ? 'Take off the blog' : 'Reject'}</button>}
              </>
            )}
            <DeleteButton label="Delete" ask={item.type === 'comment' ? 'Delete this comment for ever?' : 'Delete this note for ever?'} busy={busy} onYes={() => onAction({ kind: 'delete', id, type: item.type })} />
          </div>
        )}
    </article>
  );
}

function Inbox({ type }: { type: InboxType }) {
  const [params, setParams] = useSearchParams();
  const slug = params.get('slug');
  const [status, setStatus] = useState<BlogCommentStatus>('pending');
  const [replying, setReplying] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const inbox = useInbox({ type, status, slug });
  const index = useGuideIndex();
  const action = useInboxAction();
  const showToast = useUIStore((s) => s.showToast);
  const listRef = useRef<HTMLDivElement>(null);
  const map = indexMap(index.data);
  const items = (inbox.data?.pages ?? []).flatMap((p) => p.items);
  const [emptyTitle, emptyText] = EMPTY[type][status];

  const run = (a: InboxAction) => {
    setProblem(null);
    action.mutate(a, {
      onSuccess: (text) => {
        if (a.kind === 'reply') { drafts.delete(a.id); setReplying(null); }
        showToast({ type: 'sage', text });
        listRef.current?.focus({ preventScroll: true }); // the card may leave this list
      },
      onError: (e) => {
        if (errorStatus(e) === 401) return; // on the way to the login
        setProblem(e instanceof ReplyNotSent ? e.message : errorStatus(e) === 404 ? 'This is not there any more. The list is up to date now.' : errorText(e, 'That did not work. Please try again.'));
      },
    });
  };

  return (
    <div className="bm-stack">
      <Segmented label="Show" value={status} options={STATUS[type]} onChange={(s) => { setStatus(s); setReplying(null); setProblem(null); }} />
      {slug && (
        <div className="bm-banner">
          <span>Only from: <strong>{blogTitle(map, slug)}</strong></span>
          <button type="button" className="btn" onClick={() => setParams({}, { replace: true })}>Show all blogs</button>
        </div>
      )}
      <NamesMissing error={index.error} onRetry={() => void index.refetch()} />
      {problem && <div role="alert" className="bm-error">{problem}</div>}
      <div ref={listRef} tabIndex={-1} className="bm-stack bm-focus-target" aria-label={type === 'comment' ? 'Comments' : 'Private notes'} role="region">
        {!inbox.data ? (inbox.isError ? <LoadError error={inbox.error} what={type === 'comment' ? 'the comments' : 'the private notes'} onRetry={() => void inbox.refetch()} /> : <Loading rows={4} />)
          : items.length === 0 ? <Empty title={emptyTitle}>{emptyText}</Empty>
            : items.map((it) => (
              <InboxCard key={it.id} item={it} map={map} busy={action.isPending && action.variables?.id === it.id}
                replying={replying === it.id} onReplying={(open) => { setReplying(open ? it.id : null); if (!open) drafts.delete(it.id); }} onAction={run} />
            ))}
      </div>
      {inbox.isFetchNextPageError && <div role="alert" className="bm-error">{errorText(inbox.error)}</div>}
      {inbox.hasNextPage && (
        <button type="button" className="btn btn-block" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchingNextPage ? 'Loading…' : 'Show older'}</button>
      )}
    </div>
  );
}

export const CommentsView = () => <Inbox type="comment" />;

export const ResponsesView = () => (
  <div className="bm-stack">
    <p className="bm-hint">Private notes from readers about what they need. They never show on the blog.</p>
    <Inbox type="response" />
  </div>
);
