import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@lexdraft/ui';
import { useMeFeatures } from '@/hooks/useFirmAdmin';
import { PageHeader } from './PageHeader';
import { isIOSUI } from '@/lib/ios-ui';
import { NO_ACCESS_COPY } from '@/lib/forbidden-copy';

/**
 * A page only some accounts can use (plan or role), opened by a link, a
 * notification or a typed address while the menu hides it. Without the
 * feature the page would load and then show the server's 403 as an error
 * ("Couldn't load… Check your connection", iPhone walk 5), so it says plainly
 * that the page isn't part of this account instead. While the feature list is
 * still loading, or could not be loaded, the page renders as before.
 * Says nothing about buying a plan: no purchase prompts in the iPhone app
 * (App Store 3.1.1).
 */
export function NeedsFeature({ feature, title, children }: { feature: string; title: string; children: ReactNode }) {
  const q = useMeFeatures();
  // Only the server's answer from this session blocks: the list remembered on
  // the device (Court Mode, offline) may predate an upgrade or a role change,
  // and when /me/features fails the page renders as before.
  const features = q.dataUpdatedAt > 0 ? q.data?.features : undefined;
  if (!features || features.includes(feature)) return <>{children}</>;
  return (
    <div className="col" style={{ gap: 16 }}>
      <PageHeader title={title} />
      <EmptyState
        icon="shield"
        title="Not part of your account"
        description={NO_ACCESS_COPY}
        action={<Link to="/app/dashboard" className="btn">{isIOSUI() ? 'Go to Home' : 'Back to Dashboard'}</Link>}
      />
    </div>
  );
}
