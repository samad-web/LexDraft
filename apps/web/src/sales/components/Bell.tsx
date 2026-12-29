import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import { salesTeamApi, salesTeamKeys } from '../api';
import { fmtWhen } from '../format';
import { useNotifications } from '../queries';

/** The bell: unread alerts, open one, or mark them all read. */
export function Bell() {
  const [open, setOpen] = useState(false);
  const list = useNotifications();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  const items = (list.data ?? []).filter((a) => !a.read);
  const refresh = () => void qc.invalidateQueries({ queryKey: salesTeamKeys.notifications });
  const read = useMutation({ mutationFn: salesTeamApi.markRead, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: salesTeamApi.markAllRead, onSuccess: refresh });

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  return (
    <div ref={ref}>
      <button type="button" className="sl-icon-btn" aria-label={items.length ? `Alerts, ${items.length} new` : 'Alerts'} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Icon name="bell" size={19} />
        {items.length > 0 && <span className="sl-dot" aria-hidden>{items.length > 9 ? '9+' : items.length}</span>}
      </button>
      {open && (
        <div className="sl-bell-panel" role="dialog" aria-label="Alerts">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 6px 8px' }}>
            <strong style={{ fontSize: 14 }}>Alerts</strong>
            {items.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => readAll.mutate()} disabled={readAll.isPending}>Mark all read</button>}
          </div>
          {items.length === 0 ? (
            <div className="sl-empty">Nothing new.</div>
          ) : items.map((a) => (
            <button key={a.id} type="button" className="sl-bell-item" onClick={() => {
              read.mutate(a.id);
              setOpen(false);
              if (a.leadId) navigate(`/sales/leads/${a.leadId}`);
            }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{a.title}</div>
              {a.body && <div className="sl-row-sub">{a.body}</div>}
              <div className="body-xs">{fmtWhen(a.createdAt)}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
