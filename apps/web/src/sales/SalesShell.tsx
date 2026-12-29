import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { SalesAlert, SalesMe } from '@lexdraft/types';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { errorText } from './api';
import { AddLeadSheet } from './components/AddLeadSheet';
import { AssignmentPopup } from './components/AssignmentPopup';
import { Bell } from './components/Bell';
import { NotifyGate } from './components/NotifyGate';
import { chatApi, chatKeys, useChatUnread } from './chat/chatApi';
import { chatPage, chatToast } from './chat/logic';
import { useSetAvailable } from './queries';
import { tabActive, tabBadge, tabsFor } from './routing';
import { needsAck, useSalesStream } from './stream';
import { useSalesSignOut } from './useSalesSignOut';

const TITLES: Array<[RegExp, string]> = [
  [/^\/sales\/?$/, 'Today'],
  [/^\/sales\/deals/, 'Deals'],
  [/^\/sales\/leads\//, 'Deal'],
  [/^\/sales\/(?:calendar|meetings)/, 'Calendar'],
  [/^\/sales\/chat/, 'Chat'],
  [/^\/sales\/missed/, 'Missed'],
  [/^\/sales\/team\/./, 'Person'],
  [/^\/sales\/team/, 'Team'],
  [/^\/sales\/me/, 'Me'],
];
export const titleFor = (pathname: string) => TITLES.find(([re]) => re.test(pathname))?.[1] ?? 'Sales';

/** "I'm available" switch (PATCH /api/sales/me). Away people get no new deals. */
export function AvailableSwitch({ me }: { me: SalesMe }) {
  const set = useSetAvailable();
  const showToast = useUIStore((s) => s.showToast);
  const on = set.isPending ? !!set.variables : me.available;
  return (
    <button type="button" role="switch" aria-checked={on} className="sl-switch" disabled={set.isPending}
      onClick={() => set.mutate(!on, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not change it.') }) })}>
      <span>{on ? 'Available for new deals' : 'Away: no new deals'}</span>
      <span className="sl-switch-track" aria-hidden />
    </button>
  );
}

/** The unread count on a tab (Chat). */
export function TabBadge({ text }: { text: string }) {
  return text ? <span className="sl-tab-badge" aria-hidden>{text}</span> : null;
}
const badgeLabel = (label: string, badge: string) => (badge ? `${label}, ${badge} unread` : undefined);

/** Bottom tabs (phones) and the side nav (from 900px) share the same items. */
export function SalesTabs({ me, pathname, chatUnread }: { me: SalesMe | undefined; pathname: string; chatUnread?: number | undefined }) {
  return (
    <nav className="sl-tabs" aria-label="Sales">
      {tabsFor(me?.role).map((t) => {
        const badge = tabBadge(t, { chat: chatUnread });
        return (
          <Link key={t.to} to={t.to} aria-current={tabActive(t, pathname) ? 'page' : undefined} aria-label={badgeLabel(t.label, badge)}>
            <span className="sl-tab-icon"><Icon name={t.icon} size={20} /><TabBadge text={badge} /></span>
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function SalesShell({ me }: { me: SalesMe }) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const showToast = useUIStore((s) => s.showToast);
  const signOut = useSalesSignOut();
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const title = titleFor(location.pathname);

  useEffect(() => { document.title = `${title} · DifAi Sales`; }, [title]);
  useEffect(() => { setMenu(false); }, [location.pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  const onAlert = useCallback((a: SalesAlert) => {
    if (needsAck(a)) return; // the Accept pop-up shows it
    showToast({
      type: 'cobalt',
      text: a.body ? `${a.title}: ${a.body}` : a.title,
      durationMs: 8000,
      ...(a.leadId ? { action: { label: 'Open', onClick: () => navigate(`/sales/leads/${a.leadId}`) } } : {}),
    });
  }, [navigate, showToast]);
  // A new chat message while you are not in that chat: "<name>: <text>" with Open.
  const qc = useQueryClient();
  const chatUnread = useChatUnread().data?.total;
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  const onChat = useCallback((e: { threadId: string }) => {
    void qc.fetchQuery({ queryKey: chatKeys.threads, queryFn: chatApi.threads, staleTime: 0 }).then((threads) => {
      const t = chatToast(threads.find((x) => x.id === e.threadId), pathRef.current, document.visibilityState === 'visible');
      if (t) showToast({ type: 'cobalt', text: t.text, durationMs: 6000, action: { label: 'Open', onClick: () => navigate(t.path) } });
    }).catch(() => undefined);
  }, [qc, navigate, showToast]);
  useSalesStream(true, { onAlert, onChat });

  return (
    <div className="sl-app" data-role={me.role} data-page={chatPage(location.pathname) ? 'chat' : undefined}>
      <a href="#sales-main" className="skip-link">Skip to content</a>
      <div className="sl-layout">
        <aside className="sl-side" aria-label="Sales menu">
          <div className="sl-side-brand">
            <div className="eyebrow">DifAi Sales</div>
            <strong>{me.name}</strong>
            <div className="body-xs">{me.role === 'rep' ? 'Sales' : me.role === 'manager' ? 'Sales manager' : 'Owner'}</div>
          </div>
          {tabsFor(me.role).map((t) => {
            const badge = tabBadge(t, { chat: chatUnread });
            return (
              <Link key={t.to} to={t.to} className="sl-side-link" aria-current={tabActive(t, location.pathname) ? 'page' : undefined}
                aria-label={badgeLabel(t.label, badge)}>
                <Icon name={t.icon} size={17} /> {t.label}
                {badge && <span className="sl-side-badge" aria-hidden>{badge}</span>}
              </Link>
            );
          })}
          <div className="sl-side-foot">
            <button type="button" className="btn btn-block" onClick={() => setAdding(true)}><Icon name="plus" size={15} /> Add lead</button>
            <AvailableSwitch me={me} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <ThemeToggle />
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOut()}><Icon name="logout" size={15} /> Sign out</button>
            </div>
          </div>
        </aside>
        <div className="sl-body">
          <header className="sl-header">
            <div className="sl-header-title">
              <div className="eyebrow">DifAi Sales</div>
              <h1>{title}</h1>
            </div>
            <Bell />
            <div ref={menuRef} className="sl-header-menu-phone">
              <button type="button" className="sl-icon-btn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
                <Icon name="menu" size={19} />
              </button>
              {menu && (
                <div className="sl-menu" role="menu">
                  <div style={{ padding: '4px 8px 8px' }}>
                    <strong>{me.name}</strong>
                    <div className="body-xs">{user?.email}</div>
                  </div>
                  <AvailableSwitch me={me} />
                  <button type="button" className="btn btn-ghost btn-block" onClick={() => { setMenu(false); setAdding(true); }}><Icon name="plus" size={15} /> Add lead</button>
                  <div style={{ padding: '4px 8px' }}><ThemeToggle /></div>
                  <button type="button" className="btn btn-ghost btn-block" onClick={() => void signOut()}><Icon name="logout" size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </header>
          <main className="sl-main" id="sales-main" tabIndex={-1}>
            {user && <NotifyGate userId={user.id} />}
            <Outlet />
          </main>
        </div>
      </div>
      <SalesTabs me={me} pathname={location.pathname} chatUnread={chatUnread} />
      <AssignmentPopup me={me} />
      {adding && <AddLeadSheet me={me} onClose={() => setAdding(false)} />}
    </div>
  );
}
