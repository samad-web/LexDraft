import { useRef, useState } from 'react';
import { Skeleton } from '@lexdraft/ui';
import type { SalesMeta, SalesSettings, SalesTemplate, SalesTemplateInput } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useConfirm } from '@/components/ConfirmDialog';
import { useUIStore } from '@/store/ui';
import {
  errorText, isNotFound, salesApi, salesKeys, useSalesMeta, useSalesMutation, useSalesSettings, useSalesTemplates, useWasiTemplates,
} from '../../sales-queries';
import { META_APPROVAL_LABEL, fmtDateTime, metaApproval } from '../../sales/describe';
import { Switch } from '../../sales/editors';
import { SalesHeader } from '../../sales/SalesHeader';

// WhatsApp message templates, and the send settings (test mode / live, webhook).

export default function SalesTemplatesView() {
  const meta = useSalesMeta();
  const templates = useSalesTemplates();
  const [editing, setEditing] = useState<SalesTemplate | 'new' | null>(null);
  const [testing, setTesting] = useState<SalesTemplate | null>(null);
  // The Wasi list says which linked templates Meta has approved.
  const wasi = useWasiTemplates(true);

  return (
    <div className="col" style={{ gap: 20 }}>
      <SalesHeader title="Templates & settings"
        intro="Messages that rules and flows send. Inside 24 hours of the customer’s last message the text below goes out as written. After that, WhatsApp only allows the approved Wasi template linked to it."
        actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')} disabled={!meta.data}>New template</button>} />

      <SettingsCard />

      {templates.isLoading ? (
        <div className="col">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={90} />)}</div>
      ) : templates.isError ? (
        <p role="alert" className="body-sm">{errorText(templates.error, 'Couldn’t load the templates.')}</p>
      ) : (templates.data ?? []).length === 0 ? (
        <p className="muted body-sm">No templates yet.</p>
      ) : (
        <div className="col stagger" style={{ gap: 10 }}>
          {templates.data!.map((t) => (
            <article key={t.id} className="card" style={{ padding: 14, opacity: t.active ? 1 : 0.7 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <h2 style={{ fontSize: 14, fontWeight: 600, margin: 0, flex: 1 }}>
                  {t.name} <span className="muted" style={{ fontWeight: 400, fontSize: 12 }}>· {t.key}</span>
                </h2>
                <span className="badge">{t.wasiTemplate ? `Wasi: ${t.wasiTemplate}` : 'No Wasi template (24h only)'}</span>
                <ApprovalBadge template={t} wasi={wasi.data} />
                {!t.active && <span className="badge">Off</span>}
                <ApprovalAction template={t} wasi={wasi.data} />
                <button type="button" className="btn btn-sm" onClick={() => setTesting(t)}>Send test</button>
                <button type="button" className="btn btn-sm" onClick={() => setEditing(t)}>Edit</button>
              </div>
              <p style={{ whiteSpace: 'pre-wrap', fontSize: 13, margin: '8px 0 0' }}>{t.body}</p>
              <p className="muted" style={{ fontSize: 11, margin: '6px 0 0' }}>Changed {fmtDateTime(t.updatedAt)}</p>
            </article>
          ))}
        </div>
      )}

      {editing && meta.data && <TemplateEditor template={editing === 'new' ? null : editing} meta={meta.data} onClose={() => setEditing(null)} />}
      {testing && <TestSend template={testing} onClose={() => setTesting(null)} />}
    </div>
  );
}

function ApprovalBadge({ template, wasi }: { template: SalesTemplate; wasi: Array<{ name: string; status: string }> | undefined }) {
  const a = metaApproval(template, wasi);
  return (
    <span className="badge" title="Meta approval: needed to send this template more than 24 hours after the customer last wrote"
      style={a === 'approved' ? { background: 'var(--text-primary)', color: 'var(--bg-surface)', borderColor: 'var(--text-primary)' } : undefined}>
      {META_APPROVAL_LABEL[a]}
    </span>
  );
}

/** Submit for approval (not submitted / rejected) or Refresh status (waiting). The endpoints come with the nurture v2 work. */
function ApprovalAction({ template, wasi }: { template: SalesTemplate; wasi: Array<{ name: string; status: string }> | undefined }) {
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const a = metaApproval(template, wasi);
  const submit = useSalesMutation(() => salesApi.submitApproval(template.id), [salesKeys.templates, salesKeys.wasiTemplates]);
  const refresh = useSalesMutation(() => salesApi.approvalStatus(template.id), [salesKeys.templates, salesKeys.wasiTemplates]);
  const onError = (err: unknown) => showToast({
    type: isNotFound(err) ? 'amber' : 'vermillion',
    text: isNotFound(err) ? 'Approval from this page is not switched on yet on the server. It comes with the next update.' : errorText(err, 'Couldn’t reach Wasi'),
  });
  if (a === 'approved') return null;
  if (a === 'pending' || a === 'unknown') {
    return (
      <button type="button" className="btn btn-sm" disabled={refresh.isPending}
        onClick={() => refresh.mutate(undefined, { onSuccess: () => showToast({ type: 'sage', text: 'Status updated' }), onError })}>
        {refresh.isPending ? 'Checking…' : 'Refresh status'}
      </button>
    );
  }
  return (
    <button type="button" className="btn btn-sm" disabled={submit.isPending || !template.active}
      title={template.active ? 'Send this template to Meta for approval through Wasi' : 'Switch the template on first'}
      onClick={async () => {
        const ok = await confirm({
          title: `Submit “${template.name}” for approval?`,
          message: 'The message is sent to Meta through Wasi exactly as written. Approval usually takes from a few minutes to a day. Change the text first if needed: an approved template can’t be edited.',
          confirmLabel: 'Submit for approval',
        });
        if (ok) submit.mutate(undefined, { onSuccess: () => showToast({ type: 'sage', text: 'Submitted: waiting for Meta' }), onError });
      }}>
      {submit.isPending ? 'Submitting…' : a === 'rejected' ? 'Submit again' : 'Submit for approval'}
    </button>
  );
}

function SettingsCard() {
  const settings = useSalesSettings();
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const save = useSalesMutation((sendMode: SalesSettings['sendMode']) => salesApi.updateSettings({ sendMode }), [salesKeys.settings]);
  const s = settings.data;
  if (settings.isLoading) return <Skeleton height={120} />;
  if (!s) return <p role="alert" className="body-sm">{errorText(settings.error, 'Couldn’t load the settings.')}</p>;
  const live = s.sendMode === 'live';

  return (
    <section className="card" style={{ padding: 16 }} aria-label="Settings">
      <h2 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 10px' }}>Settings</h2>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{live ? 'Live: messages are sent on WhatsApp' : 'Test mode: messages are saved, not sent'}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            {live ? `Live since ${fmtDateTime(s.liveSince)}${s.liveBy ? ` (by ${s.liveBy})` : ''}.` : 'Send one test message below before going live.'}
          </div>
        </div>
        <button type="button" role="switch" aria-checked={live} aria-label="Send WhatsApp messages for real" className="btn btn-sm" disabled={save.isPending}
          style={{ background: live ? 'var(--text-primary)' : undefined, color: live ? 'var(--bg-surface)' : undefined }}
          onClick={async () => {
            setError(null);
            const next = live ? 'simulated' : 'live';
            const ok = await confirm(next === 'live'
              ? { title: 'Go live?', message: 'Rules and flows that are on will start sending real WhatsApp messages to customers.', confirmLabel: 'Go live' }
              : { title: 'Back to test mode?', message: 'Messages will be saved but not sent until you go live again.', confirmLabel: 'Test mode' });
            if (ok) save.mutate(next, { onError: (err) => setError(errorText(err, 'Couldn’t change the mode')) });
          }}>
          {live ? 'Live' : 'Test mode'}
        </button>
      </div>
      {error && <p role="alert" className="body-sm" style={{ margin: '8px 0 0', fontWeight: 600 }}>{error}</p>}
      <p className="body-sm" style={{ margin: '12px 0 0' }}>
        {s.webhookReady ? 'Replies and STOP are read.' : 'Wasi webhook not set up: replies and STOP are not read yet.'}
      </p>
      {s.testPhone && <p className="muted" style={{ fontSize: 12, margin: '4px 0 0' }}>Test number: {s.testPhone}</p>}
    </section>
  );
}

function TemplateEditor({ template, meta, onClose }: { template: SalesTemplate | null; meta: SalesMeta; onClose: () => void }) {
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [f, setF] = useState<SalesTemplateInput>(() => template
    ? { key: template.key, name: template.name, body: template.body, wasiTemplate: template.wasiTemplate, active: template.active }
    : { key: '', name: '', body: '', wasiTemplate: null, active: true });
  const [error, setError] = useState<string | null>(null);
  const [pickWasi, setPickWasi] = useState(false);
  const wasi = useWasiTemplates(pickWasi);
  const save = useSalesMutation((body: SalesTemplateInput) => {
    if (!template) return salesApi.createTemplate(body);
    const { key: _key, ...patch } = body;
    return salesApi.updateTemplate(template.id, patch);
  }, [salesKeys.templates]);
  const del = useSalesMutation(() => salesApi.deleteTemplate(template!.id), [salesKeys.templates]);
  const chosenWasi = wasi.data?.find((w) => w.name === f.wasiTemplate);

  function insertVar(key: string) {
    const token = `{{${key}}}`;
    const el = bodyRef.current;
    if (!el) { setF({ ...f, body: f.body + token }); return; }
    const start = el.selectionStart ?? f.body.length;
    const end = el.selectionEnd ?? start;
    setF({ ...f, body: f.body.slice(0, start) + token + f.body.slice(end) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  }

  return (
    <Modal open onClose={onClose} title={template ? 'Edit template' : 'New template'} width={640}
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.key.trim() || !f.name.trim() || !f.body.trim()) { setError('Key, name and message are needed.'); return; }
        setError(null);
        save.mutate({ ...f, key: f.key.trim(), name: f.name.trim(), wasiTemplate: f.wasiTemplate?.trim() || null }, {
          onSuccess: () => { showToast({ type: 'sage', text: 'Template saved' }); onClose(); },
          onError: (err) => setError(errorText(err, 'Couldn’t save the template')),
        });
      }}
      footer={<>
        {template && (
          <button type="button" className="btn" style={{ marginRight: 'auto' }} disabled={del.isPending}
            onClick={async () => {
              if (await confirm({ title: `Delete “${template.name}”?`, message: 'Rules or flows that use it will fail to send until you pick another template.', confirmLabel: 'Delete', danger: true })) {
                del.mutate(undefined, { onSuccess: onClose, onError: (err) => setError(errorText(err, 'Couldn’t delete it')) });
              }
            }}>Delete</button>
        )}
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
      </>}>
      <div className="col" style={{ gap: 12 }}>
        <div className="grid-2">
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Key (cannot change later)
            <input className="input" value={f.key} disabled={!!template} maxLength={60} placeholder="demo_reminder"
              onChange={(e) => setF({ ...f, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_') })} />
          </label>
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Name
            <input className="input" value={f.name} maxLength={120} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </label>
        </div>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>Message
          <textarea ref={bodyRef} className="input" rows={6} maxLength={1024} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </label>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12 }}>Add:</span>
          {meta.templateVariables.map((v) => (
            <button key={v.key} type="button" className="chip" title={v.label} onClick={() => insertVar(v.key)}>{`{{${v.key}}}`}</button>
          ))}
        </div>

        <div className="col" style={{ gap: 6 }}>
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Approved Wasi template (for messages after 24 hours)
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" style={{ flex: 1 }} value={f.wasiTemplate ?? ''} placeholder="None"
                onChange={(e) => setF({ ...f, wasiTemplate: e.target.value || null })} />
              <button type="button" className="btn btn-sm" onClick={() => setPickWasi(true)}>{pickWasi ? 'Refresh list' : 'Choose from Wasi'}</button>
            </div>
          </label>
          {pickWasi && (
            wasi.isLoading ? <Skeleton height={60} />
              : wasi.isError ? <p role="alert" className="body-sm" style={{ margin: 0 }}>{errorText(wasi.error, 'Couldn’t load the Wasi templates.')}</p>
              : (wasi.data ?? []).length === 0 ? <p className="muted body-sm" style={{ margin: 0 }}>No templates on Wasi yet.</p>
              : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                  {wasi.data!.map((w) => (
                    <li key={w.name}>
                      <button type="button" className="btn btn-ghost" aria-pressed={f.wasiTemplate === w.name}
                        style={{ width: '100%', textAlign: 'left', display: 'block', height: 'auto', padding: 8, fontWeight: f.wasiTemplate === w.name ? 600 : 400 }}
                        onClick={() => setF({ ...f, wasiTemplate: w.name })}>
                        <div style={{ fontSize: 13 }}>{w.name} <span className="badge">{w.status}</span>{w.language ? <span className="muted"> · {w.language}</span> : null}</div>
                        {w.body && <div className="muted" style={{ fontSize: 12 }}>{w.body}</div>}
                        {w.params.length > 0 && <div className="muted" style={{ fontSize: 11 }}>Fills in: {w.params.join(', ')}</div>}
                      </button>
                    </li>
                  ))}
                </ul>
              )
          )}
          {chosenWasi && chosenWasi.status.toUpperCase() !== 'APPROVED' && (
            <p className="body-sm" style={{ margin: 0 }}>This Wasi template is “{chosenWasi.status}”, not approved yet. Sends after 24 hours will fail until it is.</p>
          )}
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
          <Switch on={f.active !== false} label="Template on or off" onToggle={() => setF({ ...f, active: f.active === false })} />
          {f.active === false ? 'Off: rules and flows skip it' : 'On'}
        </div>
        {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
      </div>
    </Modal>
  );
}

function TestSend({ template, onClose }: { template: SalesTemplate; onClose: () => void }) {
  const settings = useSalesSettings();
  const showToast = useUIStore((s) => s.showToast);
  const [phone, setPhone] = useState(settings.data?.testPhone ?? '');
  const [asWasi, setAsWasi] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const send = useSalesMutation((b: { phone: string; asWasiTemplate: boolean }) => salesApi.testTemplate(template.id, b), [salesKeys.settings]);

  return (
    <Modal open onClose={onClose} title={`Send a test: ${template.name}`} width={480}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        send.mutate({ phone: phone.trim(), asWasiTemplate: asWasi }, {
          onSuccess: (r) => { setSent(r.body); showToast({ type: 'sage', text: 'Test sent' }); },
          onError: (err) => setError(errorText(err, 'Test not sent')),
        });
      }}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Close</button>
        <button type="submit" className="btn btn-primary" disabled={send.isPending || phone.trim().length < 8}>{send.isPending ? 'Sending…' : 'Send test'}</button>
      </>}>
      <div className="col" style={{ gap: 12 }}>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>WhatsApp number
          <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
        </label>
        <div className="col" style={{ gap: 4, fontSize: 13 }}>
          <label><input type="radio" checked={!asWasi} onChange={() => setAsWasi(false)} /> As plain text (works only if that number wrote in the last 24 hours)</label>
          <label><input type="radio" checked={asWasi} onChange={() => setAsWasi(true)} disabled={!template.wasiTemplate} /> As the approved Wasi template{template.wasiTemplate ? '' : ' (none linked)'}</label>
        </div>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>A test is always really sent, even in test mode. Sample values fill the {'{{variables}}'}.</p>
        {sent !== null && <p className="body-sm" style={{ whiteSpace: 'pre-wrap', margin: 0 }}>Sent: {sent}</p>}
        {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
      </div>
    </Modal>
  );
}
