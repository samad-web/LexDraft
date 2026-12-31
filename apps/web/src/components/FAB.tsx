import { useEffect, useRef, type ReactNode } from 'react';
import { isIOSUI } from '@/lib/ios-ui';
import { useNavAction } from '@/components/shell/ios-nav';

interface FABProps {
  onClick: () => void;
  ariaLabel: string;
  children: ReactNode;
}

// Mobile-only floating action button. Hidden via CSS on tablet+ so the
// same view can keep its top-right primary button on desktop and surface
// a thumb-reachable FAB on phones without conditional rendering.
//
// iPhone app: no floating button over the list (not an iOS pattern); the
// action becomes the "+" at the right of the navigation bar (IosNavBar).

let nextId = 1;

export function FAB({ onClick, ariaLabel, children }: FABProps) {
  const ios = isIOSUI();
  const click = useRef(onClick);
  click.current = onClick;
  const id = useRef(0);
  if (!id.current) id.current = nextId++;

  useEffect(() => {
    if (!ios) return;
    const mine = id.current;
    useNavAction.getState().set({ id: mine, ariaLabel, run: () => click.current() });
    return () => useNavAction.getState().clear(mine);
  }, [ios, ariaLabel]);

  if (ios) return null;
  return (
    <button type="button" className="fab" aria-label={ariaLabel} onClick={onClick}>
      {children}
    </button>
  );
}
