import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@lexdraft/ui';
import { useAuthStore } from '@/store/auth';
import { PageHeader } from './PageHeader';
import { isIOSUI } from '@/lib/ios-ui';

/**
 * A feature parked as "Coming soon" (owner 2026-11-18). Since 2026-12-03 it is
 * open for every account except those the server marks `comingSoon`
 * (COMING_SOON_EMAILS: Ananth's firm); they still see this page.
 */
export function ComingSoon({ feature, children, always }: { feature: string; children?: ReactNode; always?: boolean }) {
  const parked = useAuthStore((s) => !!s.user?.comingSoon);
  if (!parked && !always) return <>{children}</>;
  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHeader title={feature} description="Coming soon to DifAi." />
      <EmptyState
        icon="sparkle"
        title={`${feature} is coming soon`}
        description="We're finishing this feature. It will appear here as soon as it's ready."
        action={<Link to="/app/dashboard" className="btn">{isIOSUI() ? 'Go to Home' : 'Back to dashboard'}</Link>}
      />
    </div>
  );
}
