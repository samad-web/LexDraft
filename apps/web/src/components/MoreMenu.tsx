import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@lexdraft/ui';
import { isIOSUI } from '@/lib/ios-ui';

export interface MoreMenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  disabled?: boolean;
  /** Tooltip, e.g. why an item is disabled. */
  title?: string;
  /** Destructive (delete): shown in red, as iOS and the web do for such actions. */
  danger?: boolean;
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
 * Open the list upwards when it would not fit below the button: on a phone
 * the bottom tab bar (bottomReserved) covers the last items otherwise. Only
 * when there is more room above than below.
 */
export function menuOpensUp(buttonTop: number, buttonBottom: number, listHeight: number, viewportHeight: number, bottomReserved = 0): boolean {
  if (!(viewportHeight > 0)) return false;
  const below = viewportHeight - bottomReserved - buttonBottom - 6;
  if (listHeight <= below) return false;
  return buttonTop - 6 > below;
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
  const [up, setUp] = useState(false);

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setAlign(menuAlign(r.left, r.width, window.innerWidth || document.documentElement.clientWidth || 0));
    const list = ref.current.querySelector<HTMLElement>('.more-menu-list');
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    // iPhone app: 49pt tab bar + home-indicator area.
    setUp(menuOpensUp(r.top, r.bottom, list?.offsetHeight ?? 0, vh, isIOSUI() ? 90 : 0));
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
        <div className={`more-menu-list${align === 'left' ? ' is-left' : ''}${up ? ' is-up' : ''}`} role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className={`more-menu-item${it.danger ? ' is-danger' : ''}`}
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
