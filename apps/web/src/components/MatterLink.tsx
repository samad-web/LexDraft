import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCases } from '@/hooks/useCases';

/**
 * quick-win: a matter's name that opens the matter. Uses the row's case id
 * when it has one, else the one live matter with that title (case and spaces
 * ignored). Plain text when there is no such matter (a free-text label, or
 * two matters with the same title).
 *
 * Stops the click there, so a row that opens something else on click (a
 * document preview, a task drawer) still does when clicked elsewhere.
 */
export function MatterLink({
  caseId,
  label,
  className,
  children,
}: {
  caseId?: string | null;
  label: string | null | undefined;
  className?: string;
  children?: ReactNode;
}) {
  const cases = useCases(undefined, { enabled: !caseId && !!label?.trim() });
  const text = children ?? label;
  let id = caseId ?? null;
  if (!id && label?.trim()) {
    const key = label.trim().toLowerCase();
    const hits = (cases.data ?? []).filter((c) => (c.title ?? '').trim().toLowerCase() === key);
    if (hits.length === 1) id = hits[0]!.id;
  }
  if (!id) return <span className={className}>{text}</span>;
  return (
    <Link
      to={`/app/cases/${id}`}
      className={`matter-link${className ? ` ${className}` : ''}`}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      draggable={false}
      title={`Open ${label ?? 'matter'}`}
    >
      {text}
    </Link>
  );
}
