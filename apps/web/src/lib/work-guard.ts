// court-offline (2026-12-29): which page has work in progress, so DifAi never
// switches away from it by itself when the signal goes (components/OfflineGate.tsx).
// Typing, drawing, file picks and drops are seen from the page's own events;
// dictation writes through React state, so the dictation hooks call noteWork().

let workPath: string | null = null;

/** Mark the current page (or `path`) as having work in progress. */
export function noteWork(path: string | null = typeof window !== 'undefined' ? window.location.pathname : null): void {
  workPath = path;
}

export const hasWork = (path: string): boolean => workPath === path;
