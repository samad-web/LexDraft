import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth';
import { adminApi } from './api';

/** End act-as: back on the admin's own session FIRST, then tell the server. Admin routes refuse an
 *  act-as token (requireSuperadmin), so ending with it never wrote the user.impersonate.end audit
 *  row (UX review round 4). Best-effort: the session has already ended in the browser. */
export async function endActAs(o: { targetUserId: string; endLocal: () => void; callEnd: (id: string) => Promise<unknown> }): Promise<void> {
  o.endLocal();
  try { await o.callEnd(o.targetUserId); } catch { /* best-effort */ }
}

export function ImpersonationBanner() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const actAs = useAuthStore((s) => s.actAs);
  const endImpersonation = useAuthStore((s) => s.endImpersonation);
  const qc = useQueryClient();

  if (!actAs || !user) return null;

  const handleEnd = async () => {
    await endActAs({
      targetUserId: user.id,
      endLocal: () => { qc.clear(); endImpersonation(); },
      callEnd: (id) => adminApi.endImpersonation(id),
    });
    navigate('/admin');
  };

  return (
    <div
      role="alert"
      style={{
        background: '#0A0A0A',
        color: '#FAFAFA',
        padding: '10px 24px',
        display: 'flex',
        gap: 16,
        alignItems: 'center',
        justifyContent: 'space-between',
        fontSize: 13,
        borderBottom: '1px solid var(--border-default)',
      }}
    >
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <span
          className="mono acc-badge-xs"
          style={{ fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', opacity: 0.7 }}
        >
          Impersonating
        </span>
        <span>
          <strong>{user.name}</strong>
          <span style={{ opacity: 0.6, marginLeft: 8 }}>· {user.email}</span>
          {user.firm && <span style={{ opacity: 0.6, marginLeft: 8 }}>· {user.firm}</span>}
        </span>
        <span className="mono" style={{ fontSize: 11, opacity: 0.6 }}>
          as {actAs.adminEmail}
        </span>
      </div>
      <button
        type="button"
        onClick={handleEnd}
        className="btn btn-sm"
        style={{
          background: '#FAFAFA',
          color: '#0A0A0A',
          borderColor: '#FAFAFA',
        }}
      >
        End impersonation
      </button>
    </div>
  );
}
