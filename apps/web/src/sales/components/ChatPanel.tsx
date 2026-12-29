import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesMessage, SalesThread } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText, salesTeamApi, salesTeamKeys, type SalesTeamTemplate } from '../api';
import { fmtTime, fmtWhen, MESSAGE_STATUS, waHref } from '../format';
import { refreshLead, revealPhone, sendWithCheck, useTemplates, useThread, type SendResult } from '../queries';
import { Loading, LoadError } from './bits';

/** Chat order: oldest first. */
export const chatOrder = (m: SalesMessage[]) => [...m].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export function Bubbles({ messages }: { messages: SalesMessage[] }) {
  if (!messages.length) return <div className="sl-empty">No messages yet. Say hello with a template.</div>;
  return (
    <>
      {chatOrder(messages).map((m) => (
        <div key={m.id} className="sl-bubble" data-dir={m.direction}>
          {m.body}
          <span className="sl-bubble-meta">
            {fmtWhen(m.createdAt)}
            {m.direction === 'OUT' && MESSAGE_STATUS[m.status] ? ` · ${MESSAGE_STATUS[m.status]}` : ''}
            {m.automated ? ' · Automatic' : ''}
            {m.status === 'FAILED' && m.error ? ` · ${m.error}` : ''}
          </span>
        </div>
      ))}
    </>
  );
}

export function windowNote(t: Pick<SalesThread, 'windowOpenUntil'>, now = Date.now()): string {
  if (t.windowOpenUntil && new Date(t.windowOpenUntil).getTime() > now) return `Free text works until ${fmtTime(t.windowOpenUntil)}.`;
  return 'They have not written in the last 24 hours, so only approved templates can go out.';
}

/** The blocked / missing box with the by-hand way out. */
export function BlockedBox({ result, leadId, templateKey, onDone }: {
  result: Exclude<SendResult, { status: 'sent' }>; leadId: string; templateKey: string | null; onDone: () => void;
}) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [opened, setOpened] = useState(false);
  const byHand = useMutation({
    mutationFn: () => salesTeamApi.sentByHand(leadId, { body: result.body, templateKey }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: salesTeamKeys.thread(leadId) });
      refreshLead(qc, leadId);
      showToast({ type: 'sage', text: 'Saved as sent from your phone' });
      onDone();
    },
  });
  const openWa = async () => {
    try {
      const phone = await revealPhone(leadId);
      window.open(waHref(phone, result.body), '_blank', 'noopener');
      setOpened(true);
    } catch (err) {
      showToast({ type: 'vermillion', text: errorText(err, 'Could not get the number.') });
    }
  };
  return (
    <div className="sl-error" role="alert">
      {result.status === 'blocked'
        ? <><strong>Can't send from here:</strong> {result.reason}</>
        : <><strong>Fill these first:</strong> {result.missing.join(', ')}</>}
      {result.status === 'blocked' && (
        <div className="sl-composer-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => void openWa()}>Open in WhatsApp</button>
          <button type="button" className={`btn btn-sm${opened ? ' btn-primary' : ''}`} disabled={byHand.isPending} onClick={() => byHand.mutate()}>Mark as sent</button>
        </div>
      )}
    </div>
  );
}

export function Composer({ leadId, templates, thread }: { leadId: string; templates: SalesTeamTemplate[]; thread: SalesThread | undefined }) {
  const [text, setText] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [result, setResult] = useState<Exclude<SendResult, { status: 'sent' }> | null>(null);
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const body = templateKey ? { templateKey } : { text: text.trim() };
  const send = useMutation({
    mutationFn: () => sendWithCheck(leadId, body),
    onSuccess: (r) => {
      if (r.status === 'sent') {
        setText(''); setTemplateKey(''); setResult(null);
        void qc.invalidateQueries({ queryKey: salesTeamKeys.thread(leadId) });
        refreshLead(qc, leadId);
        showToast({ type: 'sage', text: thread?.sendMode === 'simulated' ? 'Saved (test mode: not sent)' : 'Sent' });
      } else setResult(r);
    },
  });
  const ready = templateKey ? true : text.trim().length > 0;
  const submit = (e: FormEvent) => { e.preventDefault(); if (ready) send.mutate(); };
  const picked = templates.find((t) => t.key === templateKey);
  return (
    <form className="sl-composer" onSubmit={submit} aria-label="Send a WhatsApp message">
      {thread && <div className="body-xs">{windowNote(thread)}{thread.sendMode === 'simulated' ? ' Test mode: messages are stored, not sent.' : ''}</div>}
      <div className="sl-field">
        <label htmlFor="cmp-template" className="sr-only">Template</label>
        <select id="cmp-template" className="input" value={templateKey} onChange={(e) => { setTemplateKey(e.target.value); setResult(null); }}>
          <option value="">Write my own message</option>
          {templates.filter((t) => t.active !== false).map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
        </select>
      </div>
      {picked ? (
        <div className="sl-bubble" data-dir="OUT" style={{ alignSelf: 'stretch', maxWidth: '100%' }}>{picked.body}</div>
      ) : (
        <div className="sl-field">
          <label htmlFor="cmp-text" className="sr-only">Message</label>
          <textarea id="cmp-text" className="input" rows={2} placeholder="Type a message" value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} />
        </div>
      )}
      {result && <BlockedBox result={result} leadId={leadId} templateKey={templateKey || null} onDone={() => { setResult(null); setText(''); setTemplateKey(''); }} />}
      {send.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(send.error, 'Could not send. Try again.')}</div>}
      <div className="sl-composer-row">
        <button type="submit" className="btn btn-primary" disabled={!ready || send.isPending}>{send.isPending ? 'Sending…' : 'Send'}</button>
      </div>
    </form>
  );
}

/** The WhatsApp thread with the lead, live (the stream refetches it on new messages). */
export function ChatPanel({ leadId }: { leadId: string }) {
  const thread = useThread(leadId);
  const templates = useTemplates();
  const box = useRef<HTMLDivElement>(null);
  const count = thread.data?.messages.length ?? 0;
  // Newest at the bottom: keep the box scrolled there (only the box, not the page).
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [count]);
  return (
    <section className="sl-card sl-chat" aria-label="WhatsApp chat">
      <div className="sl-chat-scroll" ref={box} aria-live="polite">
        {thread.isPending ? <Loading what="Loading chat…" /> : thread.isError ? <LoadError error={thread.error} retry={() => void thread.refetch()} /> : (
          <Bubbles messages={thread.data.messages} />
        )}
      </div>
      <Composer leadId={leadId} templates={templates.data ?? []} thread={thread.data} />
    </section>
  );
}
