import type { SalesAssignee, SalesChatThread, SalesMe } from '@lexdraft/types';

// Team chat rules the screens share (pure, so the tests can call them).

/** "1".."99", "99+"; empty for none. */
export const badgeText = (n: number | null | undefined): string => (!n || n <= 0 ? '' : n > 99 ? '99+' : String(n));

/** /sales/chat pages: the shell lets the chat fill the screen (no page scroll). */
export const chatPage = (pathname: string) => /^\/sales\/chat(?:\/|$)/.test(pathname);

/**
 * The phone keyboard is open when the visible area is much shorter than the
 * window (Android Chrome and iPhone Safari shrink only the visual viewport).
 */
export const keyboardOpen = (visualHeight: number, windowHeight: number) => windowHeight - visualHeight > 120;

/** The open thread's id from the address (/sales/chat/<id>), or null. 'team' is the team room. */
export function chatPathThread(pathname: string): string | null {
  const m = /^\/sales\/chat\/([^/?#]+)/.exec(pathname);
  return m ? decodeURIComponent(m[1]!) : null;
}

/** /sales/chat/team means the team room: its real id from the list. */
export function resolveThreadId(param: string | null | undefined, threads: SalesChatThread[] | undefined): string | null {
  if (!param) return null;
  if (param === 'team') return threads?.find((t) => t.kind === 'team')?.id ?? null;
  return param;
}

/** Is this thread the one on screen (by id, or the team room by its alias)? */
export function isOpenThread(pathname: string, thread: Pick<SalesChatThread, 'id' | 'kind'>): boolean {
  const open = chatPathThread(pathname);
  return !!open && (open === thread.id || (open === 'team' && thread.kind === 'team'));
}

/** The line under a thread's name: "You: ...", "Meena: ..." (team room), or the text. */
export function threadPreview(t: Pick<SalesChatThread, 'kind' | 'lastMessage'>): string {
  const m = t.lastMessage;
  if (!m) return t.kind === 'team' ? 'Everyone on the sales team' : 'No messages yet';
  const who = m.mine ? 'You: ' : t.kind === 'team' && m.authorName ? `${firstName(m.authorName)}: ` : '';
  return `${who}${m.body.replace(/\s+/g, ' ').trim()}`;
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * The Enter key in the composer: on a computer Enter sends and Shift+Enter
 * makes a new line; on a phone Enter is always a new line (Send is a button).
 * Never while an Indian-language keyboard is still composing a word.
 */
export function enterSends(e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number }, desktop: boolean): boolean {
  if (e.key !== 'Enter' || e.shiftKey) return false;
  if (e.isComposing || e.keyCode === 229) return false;
  return desktop;
}

/** A computer with a mouse or trackpad and a wide screen (not a phone or tablet). */
export function isDesktopKeyboard(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(min-width: 900px) and (pointer: fine)').matches;
}

/** People one can start a chat with: the team, without me. */
export const chatPeople = (me: Pick<SalesMe, 'id' | 'team'>): SalesAssignee[] => me.team.filter((p) => p.id !== me.id);

export const roleLabel = (role: SalesAssignee['role']) => (role === 'manager' ? 'Sales manager' : role === 'owner' ? 'Owner' : 'Sales');

/**
 * "Ask about this deal": a rep asks a manager (the first manager on the team,
 * else the team room); a manager or the owner asks in the team room.
 */
export function askTarget(me: Pick<SalesMe, 'id' | 'role' | 'team'>): { kind: 'direct'; userId: string } | { kind: 'team' } {
  if (me.role === 'rep') {
    const manager = me.team.find((p) => p.role === 'manager' && p.id !== me.id);
    if (manager) return { kind: 'direct', userId: manager.id };
  }
  return { kind: 'team' };
}

/** The deal chip in the composer and the link on a message. */
export const leadChipLabel = (lead: { name: string }) => `About: ${lead.name}`;

/** The toast for a new message while you are somewhere else. Null = no toast. */
export function chatToast(
  thread: SalesChatThread | undefined, pathname: string, visible: boolean,
): { text: string; path: string } | null {
  const m = thread?.lastMessage;
  if (!thread || !m || m.mine || thread.unread <= 0) return null;
  if (visible && isOpenThread(pathname, thread)) return null;
  const who = m.authorName ?? 'Team';
  const text = m.body.replace(/\s+/g, ' ').trim();
  return {
    text: `${thread.kind === 'team' ? `${who} (Team)` : who}: ${text.length > 90 ? `${text.slice(0, 89)}…` : text}`,
    path: `/sales/chat/${thread.id}`,
  };
}

/** Lead passed to the chat by "Ask about this deal" (router state). */
export interface ChatLeadState { lead?: { id: string; name: string } }
export const leadFromState = (state: unknown): { id: string; name: string } | null => {
  const l = (state as ChatLeadState | null)?.lead;
  return l && typeof l.id === 'string' && typeof l.name === 'string' ? { id: l.id, name: l.name } : null;
};
