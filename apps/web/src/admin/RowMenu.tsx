import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@lexdraft/ui';

export interface RowMenuItem {
  label: string;
  onSelect: () => void;
  /** Red text and a divider above: Delete and other actions that can't be undone. */
  danger?: boolean;
  hidden?: boolean;
}

/**
 * "Manage ▾" menu for a table row. The list is drawn in a portal with fixed
 * position, so a table that scrolls sideways (or a card with overflow
 * hidden) can't clip it; it opens upward when there is no room below.
 * Closes on outside click, Escape, scroll or selection.
 */
export function RowMenu({ items, label = 'Manage', ariaLabel }: { items: RowMenuItem[]; label?: string; ariaLabel?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const shown = items.filter((i) => !i.hidden);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const h = list.current?.offsetHeight ?? 220;
    const w = list.current?.offsetWidth ?? 220;
    const up = r.bottom + h + 8 > window.innerHeight && r.top - h - 8 > 0;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    setPos({ top: up ? r.top - h - 6 : r.bottom + 6, left, up });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!btn.current?.contains(t) && !list.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); btn.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  if (shown.length === 0) return null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="btn btn-sm acc-rowmenu-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => { setPos(null); setOpen((o) => !o); }}
      >
        {label} <Icon name="chevronD" size={13} />
      </button>
      {open && createPortal(
        <div
          ref={list}
          role="menu"
          className="more-menu-list acc-rowmenu-list"
          style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, right: 'auto', zIndex: 80 }}
        >
          {shown.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`more-menu-item${it.danger ? ' acc-rowmenu-danger' : ''}`}
              onClick={() => { setOpen(false); it.onSelect(); }}
            >
              {it.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
