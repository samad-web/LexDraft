import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { BlogStaffMe } from '@lexdraft/types';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useUIStore } from '@/store/ui';
import { blogsApi, errorStatus, errorText } from './api';
import { num, plural } from './format';
import { forgetSession, useOverview } from './queries';
import { BLOGS_TABS, tabActive, titleFor, type BlogsTab } from './routing';

/** Signs out of the blog manager only. The DifAi account in this browser stays as it is. */
export function useBlogsSignOut() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  return useMutation({
    mutationFn: () => blogsApi.signOut().catch((e: unknown) => { if (errorStatus(e) !== 401) throw e; }),
    onSuccess: () => { forgetSession(qc, false); navigate('/blogs/login', { replace: true }); },
    // The cookie can only be cleared by the server: do not show "signed out" when it is not.
    onError: (e) => showToast({ type: 'vermillion', text: `You are still signed in. ${errorText(e)}` }),
  });
}

type Counts = { comments: number; responses: number };
const badgeOf = (t: BlogsTab, c: Counts | undefined) => (t.badge && c ? c[t.badge] : 0);

function TabLinks({ pathname, counts, className, size }: { pathname: string; counts: Counts | undefined; className: string; size: number }) {
  return (
    <>
      {BLOGS_TABS.map((t) => {
        const n = badgeOf(t, counts);
        return (
          <Link key={t.to} to={t.to} className={className} aria-current={tabActive(t, pathname) ? 'page' : undefined}
            aria-label={n ? `${t.label}, ${plural(n, 'waiting', 'waiting')}` : undefined}>
            <Icon name={t.icon} size={size} aria-hidden />
            <span>{t.label}</span>
            {n > 0 && <span className="bm-badge" aria-hidden>{n > 99 ? '99+' : num(n)}</span>}
          </Link>
        );
      })}
    </>
  );
}

export function BlogsShell({ me }: { me: BlogStaffMe }) {
  const { pathname } = useLocation();
  const counts = useOverview(30).data?.waiting;
  const signOut = useBlogsSignOut();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtn = useRef<HTMLButtonElement>(null);
  const title = titleFor(pathname);

  useEffect(() => { document.title = `${title} · DifAi Blogs`; }, [title]);
  useEffect(() => { setMenu(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); menuBtn.current?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menu]);

  const account = (
    <>
      <div className="bm-who"><strong>{me.name}</strong><span>{me.email}</span></div>
      <div className="bm-account-row">
        <ThemeToggle />
        <button type="button" className="btn" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
          <Icon name="logout" size={15} aria-hidden /> {signOut.isPending ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </>
  );

  return (
    <div className="bm-app">
      <a href="#blogs-main" className="skip-link">Skip to content</a>
      <div className="bm-layout">
        <aside className="bm-side" aria-label="DifAi Blogs">
          <div className="bm-brand">DifAi Blogs</div>
          <nav aria-label="Pages"><TabLinks pathname={pathname} counts={counts} className="bm-side-link" size={17} /></nav>
          <div className="bm-side-foot">{account}</div>
        </aside>
        <div className="bm-body">
          <header className="bm-header">
            <div><span className="bm-header-brand">DifAi Blogs</span><h1>{title}</h1></div>
            <div ref={menuRef} className="bm-phone-only">
              <button ref={menuBtn} type="button" className="btn bm-icon-btn" aria-label="Your account" aria-expanded={menu} aria-controls="blogs-account" onClick={() => setMenu((v) => !v)}>
                <Icon name="user" size={19} aria-hidden />
              </button>
              {menu && <div className="bm-menu" id="blogs-account">{account}</div>}
            </div>
          </header>
          <main className="bm-main" id="blogs-main" tabIndex={-1}><Outlet /></main>
        </div>
      </div>
      <nav className="bm-tabs" aria-label="Pages"><TabLinks pathname={pathname} counts={counts} className="bm-tab" size={20} /></nav>
    </div>
  );
}
