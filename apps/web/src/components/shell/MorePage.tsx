import { useMemo, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { useUIStore, type ThemeMode } from '@/store/ui';
import { useCredits } from '@/hooks/useCredits';
import { useLandAccess } from '@/hooks/useLandAccess';
import { useMeFeatures } from '@/hooks/useFirmAdmin';
import { useBilling } from '@/hooks/useBilling';
import { planHeaderText } from '@/lib/current-plan';
import { useTeamChatUnreadTotal } from '@/hooks/useTeamChat';
import { useSignOut } from '@/hooks/useAuth';
import { useConfirm } from '@/components/ConfirmDialog';
import { visibleNavGroups, type NavItem } from './nav-config';
import { moreGroups } from './more-groups';
import { creditAmount } from '@/lib/credit-costs';

// iOS system colours for the rounded icon squares, as in iPhone Settings.
const GROUP_TINT: Record<string, string> = {
  Home: '#5856D6',
  Court: '#FF9500',
  Matters: '#007AFF',
  Work: '#34C759',
  'Draft & AI': '#AF52DE',
  'Research & Tools': '#5AC8FA',
  Billing: '#FF2D55',
};
const tintFor = (group: string) => GROUP_TINT[group] ?? '#8E8E93';

function RowIcon({ name, tint }: { name: IconName; tint: string }) {
  return (
    <span className="ios-row-icon" style={{ '--tint': tint } as CSSProperties} aria-hidden>
      <Icon name={name} size={17} />
    </span>
  );
}

function Chevron() {
  return (
    <svg className="ios-row-chevron" width="8" height="13" viewBox="0 0 8 13" aria-hidden>
      <path d="M1.5 1.5 6.5 6.5 1.5 11.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const APPEARANCE: Array<{ mode: ThemeMode; label: string }> = [
  { mode: 'system', label: 'Automatic' },
  { mode: 'light', label: 'Light' },
  { mode: 'dark', label: 'Dark' },
];

/**
 * iPhone app: the More tab. Every section that is not a tab, grouped like iOS
 * Settings, plus the account, appearance and sign out (which were on the web
 * top bar). Route /app/more; the website and Android keep the drawer.
 */
export function MorePage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const themeMode = useUIStore((s) => s.themeMode);
  const setThemeMode = useUIStore((s) => s.setThemeMode);
  const toggleCmdK = useUIStore((s) => s.toggleCmdK);
  const credits = useCredits();
  const meFeatures = useMeFeatures();
  const billing = useBilling();
  const land = useLandAccess(!!user);
  const chatUnread = useTeamChatUnreadTotal();
  const signOut = useSignOut();
  const confirm = useConfirm();
  const hasTeam = (billing.data?.current?.munshiSeats ?? 0) > 0;

  const groups = useMemo(
    () => moreGroups(
      visibleNavGroups(meFeatures.data?.features ?? [], user?.plan, { hasTeam, comingSoon: user?.comingSoon }),
      land.data?.status,
    ),
    [meFeatures.data, user?.plan, user?.comingSoon, hasTeam, land.data?.status],
  );

  const initials = (user?.name || 'A').split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  // Same plan name as Plan & billing (lib/current-plan), not the raw tier.
  // With the plan's state when it is not active (no status badge on this screen).
  const detail = [planHeaderText(billing.data?.current), user?.role].filter(Boolean).join(' · ');
  const creditText = !credits.data ? '' : credits.data.unlimited ? 'Unlimited' : `${creditAmount(credits.data.balance)} left`;

  const onSignOut = async () => {
    if (await confirm({ title: 'Sign out of DifAi?', confirmLabel: 'Sign out', cancelLabel: 'Cancel', danger: true })) {
      await signOut();
      navigate('/');
    }
  };

  const row = (item: NavItem, tint: string) => (
    <button key={item.id} type="button" className="ios-row" onClick={() => navigate(item.to)}>
      <RowIcon name={item.icon} tint={tint} />
      <span className="ios-row-label">{item.label}</span>
      {item.id === 'team-chat' && chatUnread > 0 && <span className="ios-row-badge">{chatUnread > 99 ? '99+' : chatUnread}</span>}
      {item.badge === 'SOON' && <span className="ios-row-value">Soon</span>}
      <Chevron />
    </button>
  );

  return (
    <div className="ios-more">
      <h1 className="ios-large-title" data-large-title="More">More</h1>

      <button type="button" className="ios-search-field" onClick={() => toggleCmdK(true)}>
        <Icon name="search" size={16} />
        <span>Search matters, CNR, clients</span>
      </button>

      <div className="ios-group">
        <button type="button" className="ios-row ios-row-account" onClick={() => navigate('/app/settings')}>
          <span className="ios-avatar" aria-hidden>{initials}</span>
          <span className="ios-row-text">
            <span className="ios-row-title">{user?.name || 'Advocate'}</span>
            <span className="ios-row-sub">{detail || 'Profile, security and notifications'}</span>
          </span>
          <Chevron />
        </button>
        <div className="ios-row ios-row-static">
          <RowIcon name="sparkle" tint="#FF9500" />
          <span className="ios-row-label">AI credits</span>
          <span className="ios-row-value">{creditText}</span>
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.title} className="ios-section">
          <h2 className="ios-group-title">{g.title}</h2>
          <div className="ios-group">{g.items.map((item) => row(item, tintFor(g.title)))}</div>
        </section>
      ))}

      <section className="ios-section">
        <h2 className="ios-group-title">Appearance</h2>
        <div className="ios-group ios-group-pad">
          <div className="ios-segmented" role="radiogroup" aria-label="Appearance">
            {APPEARANCE.map((a) => (
              <button
                key={a.mode}
                type="button"
                role="radio"
                aria-checked={themeMode === a.mode}
                className={`ios-segment${themeMode === a.mode ? ' is-on' : ''}`}
                onClick={() => setThemeMode(a.mode)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
        <p className="ios-group-foot">Automatic follows your iPhone&rsquo;s Light or Dark setting.</p>
      </section>

      <div className="ios-group">
        <button type="button" className="ios-row" onClick={() => navigate('/app/settings')}>
          <RowIcon name="settings" tint="#8E8E93" />
          <span className="ios-row-label">Settings</span>
          <Chevron />
        </button>
      </div>

      <div className="ios-group">
        <button type="button" className="ios-row ios-row-danger" onClick={() => void onSignOut()}>
          Sign Out
        </button>
      </div>
    </div>
  );
}
