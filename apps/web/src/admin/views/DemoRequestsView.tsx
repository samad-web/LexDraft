import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Skeleton } from '@lexdraft/ui';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { DemoCalendarPanel } from './DemoCalendarPanel';

// =============================================================================
// Demo requests (api: demo-requests.service): the old "Get a demo" form,
// and since 2026-12-27 bookings made on DifAi's own booking page (type
// 'schedule', with the time and Meet link). The panel above connects that
// page to Google Calendar. Sales moves each request along: new -> contacted ->
// demoed -> won | lost.
// =============================================================================

type DemoStatus = 'new' | 'contacted' | 'demoed' | 'missed' | 'won' | 'lost';

export interface DemoRequestRow {
  id: string;
  submittedAt: string;
  name: string;
  email: string;
  firmName: string | null;
  phone: string | null;
  preferredTime: string | null;
  message: string | null;
  demoType: 'contact' | 'schedule';
  status: DemoStatus;
  scheduledAt?: string | null;
  city?: string | null;
  practiceSize?: string | null;
  isAdvocate?: boolean | null;
  phoneVerified?: boolean;
  meetUrl?: string | null;
}

const STATUS_LABEL: Record<DemoStatus, string> = {
  new: 'New', contacted: 'Contacted', demoed: 'Demo done', missed: 'Missed the call', won: 'Won', lost: 'Lost',
};
const TYPE_LABEL: Record<DemoRequestRow['demoType'], string> = {
  contact: 'Call back', schedule: 'Booked a demo',
};
const KEY = ['admin', 'demo-requests'];
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});

/** wa.me link for an E.164 number (+91…). */
export function whatsAppLink(phone: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}`;
}

export function DemoRequestsView() {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const { data, isLoading, isError } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ items: DemoRequestRow[] }>('/admin/demo-requests'),
  });
  const setStatus = useMutation({
    mutationFn: (b: { id: string; status: DemoStatus }) =>
      api.patch<DemoRequestRow>(`/admin/demo-requests/${b.id}`, { status: b.status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t change the status' }),
  });
  const items = data?.items ?? [];
  const DEMO_LIST_CAP = 200;
  const fresh = items.filter((r) => r.status === 'new').length;

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Clients &amp; users · Demo requests</div>
        <h1 className="display-md">Demo requests</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 680, lineHeight: 1.55 }}>
          Demo bookings go on your Google Calendar with a Meet link. Bookings made on DifAi’s own booking page
          also appear here, with the old form’s requests, newest first.
          {!isLoading && !isError && <> {fresh === 0 ? 'Nothing new.' : `${fresh} new, not contacted yet.`}</>}
          {/* The server sends the newest 200 (demo-requests.service list): counts here are of those. */}
          {items.length >= DEMO_LIST_CAP && <> Showing the newest {DEMO_LIST_CAP}; the counts are of these.</>}
        </p>
      </header>

      <DemoCalendarPanel />

      <section className="card" style={{ padding: 0, overflowX: 'auto' }}>
        {isLoading ? (
          <div className="col" style={{ gap: 8, padding: 20 }}>
            {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={48} />)}
          </div>
        ) : isError ? (
          <p className="body-sm" role="alert" style={{ padding: 20 }}>Couldn’t load demo requests. Refresh to try again.</p>
        ) : items.length === 0 ? (
          <p className="body-sm muted" style={{ padding: 20 }}>No demo requests yet.</p>
        ) : (
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ textAlign: 'left' }}>
                {['Sent', 'Who', 'Contact', 'Type', 'Note', 'Status'].map((h) => (
                  <th key={h} style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-subtle)' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} style={{ verticalAlign: 'top' }}>
                  <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>{dateTimeFmt.format(new Date(r.submittedAt))}</td>
                  <td style={{ padding: '12px 14px' }}>
                    <div style={{ fontWeight: 600 }}>{r.name}</div>
                    {r.firmName && <div className="muted">{r.firmName}</div>}
                    {(r.city || r.practiceSize) && <div className="muted">{[r.city, r.practiceSize].filter(Boolean).join(' · ')}</div>}
                    {r.isAdvocate && <div className="muted">Enrolled advocate</div>}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <div><a href={`mailto:${r.email}`}>{r.email}</a></div>
                    {r.phone && (
                      <div>
                        <a href={whatsAppLink(r.phone)} target="_blank" rel="noopener noreferrer">{r.phone}</a>
                        {r.phoneVerified && <span className="muted" title="Proved with the WhatsApp code"> ✓</span>}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '12px 14px', whiteSpace: 'nowrap' }}>{TYPE_LABEL[r.demoType]}</td>
                  <td style={{ padding: '12px 14px', maxWidth: 320 }}>
                    {r.preferredTime && <div style={{ fontWeight: r.scheduledAt ? 600 : undefined }}>{r.scheduledAt ? 'Call: ' : 'Time: '}{r.preferredTime}</div>}
                    {r.meetUrl && <div><a href={r.meetUrl} target="_blank" rel="noopener noreferrer">Meet link</a></div>}
                    {r.message ? <div style={{ whiteSpace: 'pre-wrap' }}>{r.message}</div> : !r.preferredTime && <span className="muted">-</span>}
                  </td>
                  <td style={{ padding: '12px 14px' }}>
                    <select
                      className="input"
                      aria-label={`Status for ${r.name}`}
                      value={r.status}
                      disabled={setStatus.isPending}
                      onChange={(e) => setStatus.mutate({ id: r.id, status: e.target.value as DemoStatus })}
                      style={{ minWidth: 120 }}
                    >
                      {(Object.keys(STATUS_LABEL) as DemoStatus[]).map((s) => (
                        <option key={s} value={s}>{STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
