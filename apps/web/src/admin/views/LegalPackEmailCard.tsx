import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, type BadgeTone } from '@lexdraft/ui';
import type { AdminLegalPackResendResponse, AdminLegalPackSends, LegalPackReason, LegalPackStatus } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { fmtWhen } from '../billing-queries';

const STATUS_TONE: Record<LegalPackStatus, BadgeTone> = { sent: 'sage', failed: 'vermillion', skipped: 'amber' };
const REASON_LABEL: Record<LegalPackReason, string> = {
  first_payment: 'first payment', complimentary: 'free account', manual_resend: 'sent again by hand',
};

/** The Terms + Privacy PDF email for this firm's owner, and "Send again" (legal-pack-email.md). */
export function LegalPackEmailCard({ firmId }: { firmId: string }) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const key = ['admin', 'legal-pack', firmId];
  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => api.get<AdminLegalPackSends>('/admin/legal-pack/sends', { firmId }),
  });
  const resend = useMutation({
    mutationFn: (userId: string) => api.post<AdminLegalPackResendResponse>('/admin/legal-pack/resend', { userId }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: key });
      showToast(r.status === 'sent'
        ? { type: 'sage', text: 'Terms & Privacy PDF sent' }
        : { type: 'vermillion', text: `Not sent: ${r.error ?? r.status}` });
    },
    onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Could not send it' }),
  });

  const last = data?.items[0];
  const owner = data?.owner;
  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 12 }}>Terms &amp; Privacy emails</h2>
      {isLoading ? <div className="muted">Loading…</div> : isError || !data ? <div role="alert">Could not load the Terms &amp; Privacy emails.</div> : (
        <div className="col" style={{ gap: 8 }}>
          <div className="body-sm">
            To: {owner ? <span className="mono">{owner.email}</span> : <span className="muted">no active user</span>}
          </div>
          {last ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Badge tone={STATUS_TONE[last.status]}>{last.status}</Badge>
              <span className="body-sm">v{last.version} · {REASON_LABEL[last.reason]}</span>
              <span className="mono muted body-sm">{fmtWhen(last.sentAt ?? last.createdAt)}</span>
            </div>
          ) : <div className="muted body-sm">Not sent yet.</div>}
          {last?.error && <div className="body-sm muted">{last.error}</div>}
          {!data.document.ready && (
            <div className="body-sm" role="alert" style={{ color: 'var(--danger)' }}>
              The PDF is not ready to send: {data.document.error}
            </div>
          )}
          {data.items.length > 1 && <div className="muted body-sm">{data.items.length} attempts in all.</div>}
          <div>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!owner || resend.isPending}
              onClick={() => owner && resend.mutate(owner.userId)}>
              {resend.isPending ? 'Sending…' : 'Send again'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
