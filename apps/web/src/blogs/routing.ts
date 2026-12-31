import type { IconName } from '@lexdraft/ui';

// Where the blog manager app (/blogs) sits (App.tsx) and its tabs.

/** The app itself, never a guide page: "/blogs-..." is not a match. */
export const isBlogsPath = (pathname: string) => pathname === '/blogs' || pathname.startsWith('/blogs/');

export interface BlogsTab { to: string; label: string; icon: IconName; badge?: 'comments' | 'responses' }

export const BLOGS_TABS: BlogsTab[] = [
  { to: '/blogs', label: 'Overview', icon: 'home' },
  { to: '/blogs/list', label: 'Blogs', icon: 'documents' },
  { to: '/blogs/comments', label: 'Comments', icon: 'chat', badge: 'comments' },
  { to: '/blogs/responses', label: 'Responses', icon: 'mail', badge: 'responses' },
  { to: '/blogs/posting', label: 'Posting', icon: 'calendar' },
];

export const tabActive = (t: BlogsTab, pathname: string) =>
  t.to === '/blogs' ? /^\/blogs\/?$/.test(pathname) : pathname === t.to || pathname.startsWith(`${t.to}/`);

export const titleFor = (pathname: string) => BLOGS_TABS.find((t) => tabActive(t, pathname))?.label ?? 'Overview';

/** Where to go after signing in: the page the person was on, only inside /blogs. */
export function afterSignIn(from: unknown): string {
  if (typeof from !== 'string' || !isBlogsPath(from.split(/[?#]/)[0]!)) return '/blogs';
  return /^\/blogs\/(login|set-password)/.test(from) ? '/blogs' : from;
}

export type Days = 7 | 30 | 90;
export const DAY_CHOICES: Days[] = [7, 30, 90];
export const readDays = (v: string | null): Days => (v === '7' ? 7 : v === '90' ? 90 : 30);
/** Keeps the chosen period when moving between pages (30 is the default and stays out of the address). */
export const withDays = (path: string, days: Days) => (days === 30 ? path : `${path}?days=${days}`);
