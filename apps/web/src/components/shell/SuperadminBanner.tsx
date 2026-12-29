import { Link } from 'react-router-dom';

/** Shown in the app to a signed-in superadmin, with the way back to the console. */
export function SuperadminBanner() {
  return (
    <div className="superadmin-banner">
      <span>Superadmin mode · viewing all firm data</span>
      <Link to="/admin" className="superadmin-banner-link">Open admin console →</Link>
    </div>
  );
}
