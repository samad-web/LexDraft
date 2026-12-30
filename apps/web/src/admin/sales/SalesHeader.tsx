import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { useNotifications, salesApi, salesKeys, useSalesMutation, useSalesSettings } from '../sales-queries';
import { fmtDateTime } from './describe';

/** Page title for the sales screens, with the alerts bell and the test-mode note. */
export function SalesHeader({ title, intro, actions, onOpenLead }: {
  title: string;
  intro?: ReactNode;
  actions?: ReactNode;
  /** Clicking an alert about a lead opens it. */
  onOpenLead?: (leadId: string) => void;
}) {
  const settings = useSalesSettings();
  // On the WhatsApp templates page the settings are on this page, further down.
  const onTemplates = useLocation().pathname.replace(/\/$/, '') === '/admin/sales/templates';
  return (
    <header className="col" style={{ gap: 8 }}>
      <div className="eyebrow">Sales · {title}</div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <h1 className="display-md" style={{ margin: 0, flex: 1, minWidth: 200 }}>{title}</h1>
        {actions}
        <AlertsBell onOpenLead={onOpenLead} />
      </div>
      {intro && <p className="muted" style={{ fontSize: 13, maxWidth: 720, lineHeight: 1.55, margin: 0 }}>{intro}</p>}
      {settings.data?.sendMode === 'simulated' && (
        <p className="body-sm" style={{ margin: 0, padding: '8px 12px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)' }}>
          Test mode: WhatsApp messages are saved but not sent.{' '}
          {onTemplates ? (
            <>Go live under{' '}
              <a href="#tpl-settings-title" onClick={(e) => { e.preventDefault(); document.getElementById('tpl-settings-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Sending settings</a>
              {' '}below.</>
          ) : (
            <>Go live under Sending settings on the <Link to="/admin/sales/templates">WhatsApp templates</Link> page.</>
          )}
        </p>
      )}
    </header>
  );
}

function AlertsBell({ onOpenLead }: { onOpenLead?: (leadId: string) => void }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const openLead = onOpenLead ?? ((id: string) => navigate(`/admin/sales?lead=${id}`));
  const { data } = useNotifications();
  const markRead = useSalesMutation((ids: string[] | 'all') => salesApi.markRead(ids), [salesKeys.notifications]);
  const unread = (data ?? []).filter((n) => !n.read).length;
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="btn btn-sm" aria-expanded={open} aria-label={`Alerts, ${unread} unread`} onClick={() => setOpen((o) => !o)}>
        <Icon name="bell" size={14} /> {unread > 0 ? unread : ''}
      </button>
      {open && (
        <div className="card" role="dialog" aria-label="Alerts"
          style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', width: 340, maxHeight: 420, overflowY: 'auto', zIndex: 30, padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ flex: 1 }}>Alerts</strong>
            {unread > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => markRead.mutate('all')}>Mark all read</button>}
          </div>
          {(data ?? []).length === 0 ? (
            <p className="muted" style={{ fontSize: 12 }}>No alerts yet.</p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} className="col">
              {data!.map((n) => (
                <li key={n.id}>
                  <button type="button" className="btn btn-ghost" style={{ width: '100%', textAlign: 'left', display: 'block', height: 'auto', padding: 8, fontWeight: n.read ? 400 : 600 }}
                    onClick={() => {
                      if (!n.read) markRead.mutate([n.id]);
                      if (n.leadId) { openLead(n.leadId); setOpen(false); }
                    }}>
                    <div style={{ fontSize: 13 }}>{n.title}</div>
                    {n.body && <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{n.body}</div>}
                    <div className="muted" style={{ fontSize: 11, fontWeight: 400 }}>{fmtDateTime(n.createdAt)}</div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
