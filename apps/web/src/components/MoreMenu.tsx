import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@lexdraft/ui';

export interface MoreMenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  disabled?: boolean;
  /** Tooltip, e.g. why an item is disabled. */
  title?: string;
}

/**
 * Which edge of the button the open list lines up with: the left edge for a
 * button on the left half of the screen (the list grows rightwards), the
 * right edge otherwise. Unknown width keeps the desktop default (right).
 */
export function menuAlign(buttonLeft: number, buttonWidth: number, viewportWidth: number): 'left' | 'right' {
  if (!(viewportWidth > 0)) return 'right';
  return buttonLeft + buttonWidth / 2 < viewportWidth / 2 ? 'left' : 'right';
}

/**
 * "More ▾" overflow menu for secondary page actions, so a header can keep
 * one or two visible buttons. Closes on outside click, Escape, or selection.
 */
export function MoreMenu({ items, label = 'More' }: { items: MoreMenuItem[]; label?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Which edge of the button the list lines up with. A list hung from the
  // left edge of a right-hand button runs off a phone screen, so pick the
  // side with more room when the menu opens.
  const [align, setAlign] = useState<'right' | 'left'>('right');

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setAlign(menuAlign(r.left, r.width, window.innerWidth || document.documentElement.clientWidth || 0));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (items.length === 0) return null;

  return (
    <div className="more-menu" ref={ref}>
      <button
        type="button"
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label} <Icon name="chevronD" size={14} />
      </button>
      {open && (
        <div className={`more-menu-list${align === 'left' ? ' is-left' : ''}`} role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className="more-menu-item"
              disabled={it.disabled}
              title={it.title}
              onClick={() => { setOpen(false); it.onSelect(); }}
            >
              {it.icon && <Icon name={it.icon} size={14} />}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
