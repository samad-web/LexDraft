import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** The tab a URL value names, or the default when it names none we know. */
export function tabFromParam<T extends string>(raw: string | null, tabs: readonly T[], fallback: T): T {
  return raw !== null && (tabs as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/**
 * A page's active tab, kept in the URL (`?tab=`) so refreshes and shared
 * links land on the same tab. Switching tabs REPLACES the current history
 * entry (iPhone check 2026-12-30): Back leaves the page for wherever the
 * user came from instead of stepping back through every tab they tapped,
 * and the iPhone nav bar never offers "‹ ABC v. XYZ" while on ABC v. XYZ.
 * The default tab is left out of the URL. Other query params are kept.
 */
export function useUrlTab<T extends string>(
  tabs: readonly T[],
  fallback: T,
  key = 'tab',
): [T, (next: T) => void] {
  const [params, setParams] = useSearchParams();
  const tab = tabFromParam(params.get(key), tabs, fallback);

  const setTab = useCallback(
    (next: T) => {
      if (next === tab) return;
      setParams((prev) => {
        const p = new URLSearchParams(prev);
        if (next === fallback) p.delete(key);
        else p.set(key, next);
        return p;
      }, { replace: true });
    },
    [tab, fallback, key, setParams],
  );

  return [tab, setTab];
}
