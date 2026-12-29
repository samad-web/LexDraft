import type { Invoice, InvoiceStatus } from '@lexdraft/types';
import { Icon } from '@lexdraft/ui';
import { Modal } from './Modal';
import { useAuthStore } from '@/store/auth';
import { invoiceMessage, openWhatsAppText } from '@/lib/whatsapp-share';
import { useCan } from '@/hooks/useFirmAdmin';
import { useDeleteInvoice, useMarkInvoicePaid } from '@/hooks/useInvoices';
import { useConfirm } from './ConfirmDialog';
import { MatterLink } from './MatterLink';
import { useCases } from '@/hooks/useCases';
import { useUIStore } from '@/store/ui';

interface Props {
  open: boolean;
  invoice: Invoice | null;
  onClose: () => void;
  /** Open the edit form for this invoice. */
  onEdit?: (invoice: Invoice) => void;
}

function errText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error
    ?? (err as Error)?.message
    ?? fallback;
}

const STATUS_BADGE: Record<InvoiceStatus, { label: string; cls: string }> = {
  paid:    { label: 'Paid',    cls: 'cm-pill cm-pill--soft' },
  pending: { label: 'Pending', cls: 'cm-pill cm-pill--line' },
  overdue: { label: 'Overdue', cls: 'cm-pill cm-pill--ink'  },
};

function formatINR(value: number): string {
  return value.toLocaleString('en-IN');
}

function formatLongDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function daysUntil(iso: string): number {
  const due = new Date(`${iso}T00:00:00`).getTime();
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00').getTime();
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
}

export function InvoiceDetailModal({ open, invoice, onClose, onEdit }: Props) {
  const me = useAuthStore((s) => s.user?.name);
  const canEdit = useCan('billing.invoice');
  const markPaid = useMarkInvoicePaid();
  const del = useDeleteInvoice();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const cases = useCases(undefined, { enabled: open && !!invoice?.caseId });
  if (!invoice) return null;
  const caseTitle = invoice.caseId ? cases.data?.find((c) => c.id === invoice.caseId)?.title : undefined;

  const onMarkPaid = () => {
    markPaid.mutate(invoice.id, {
      onSuccess: (saved) => showToast({ type: 'sage', text: `Invoice ${saved.invoiceNo} marked paid` }),
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Could not mark the invoice paid') }),
    });
  };
  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete invoice ${invoice.invoiceNo}?`,
      message: 'The invoice is removed from your records and reports. This cannot be undone.',
      confirmLabel: 'Delete invoice',
      danger: true,
    });
    if (!ok) return;
    del.mutate(invoice.id, {
      onSuccess: () => {
        showToast({ type: 'sage', text: `Invoice ${invoice.invoiceNo} deleted` });
        onClose();
      },
      onError: (err) => showToast({ type: 'vermillion', text: errText(err, 'Could not delete the invoice') }),
    });
  };

  const badge = STATUS_BADGE[invoice.status];
  const due = daysUntil(invoice.dueDate);
  const dueLabel =
    invoice.status === 'paid'
      ? 'Settled'
      : due > 0
        ? `Due in ${due} day${due === 1 ? '' : 's'}`
        : due === 0
          ? 'Due today'
          : `Overdue by ${Math.abs(due)} day${Math.abs(due) === 1 ? '' : 's'}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow="Invoice detail"
      title={invoice.invoiceNo}
      width={520}
      footer={
        <>
          <button
            type="button"
            className="btn"
            title="Send the invoice details to the client on WhatsApp"
            onClick={() => openWhatsAppText(invoiceMessage({
              invoiceNo: invoice.invoiceNo,
              amount: `₹${formatINR(invoice.amountInr)}`,
              issued: formatLongDate(invoice.issuedDate),
              due: formatLongDate(invoice.dueDate),
              paid: invoice.status === 'paid',
            }, me))}
          >
            <Icon name="chat" size={14} /> Share on WhatsApp
          </button>
          {canEdit && (
            <button type="button" className="btn" onClick={onDelete} disabled={del.isPending}>
              <Icon name="trash" size={14} /> {del.isPending ? 'Deleting…' : 'Delete'}
            </button>
          )}
          {canEdit && onEdit && (
            <button type="button" className="btn" onClick={() => onEdit(invoice)}>
              <Icon name="edit" size={14} /> Edit
            </button>
          )}
          {canEdit && invoice.status !== 'paid' && (
            <button type="button" className="btn btn-primary" onClick={onMarkPaid} disabled={markPaid.isPending}>
              <Icon name="check" size={14} /> {markPaid.isPending ? 'Saving…' : 'Mark paid'}
            </button>
          )}
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="cm-invdetail">
        <div className="cm-invdetail-amount">
          <div className="cm-invdetail-head">
            <span className="cm-label">Amount</span>
            <span className={badge.cls}>{badge.label}</span>
          </div>
          <div className="cm-invdetail-figure">₹{formatINR(invoice.amountInr)}</div>
          <div className={`cm-invdetail-due${invoice.status !== 'paid' && due < 0 ? ' is-overdue' : ''}`}>{dueLabel}</div>
        </div>

        <div className="cm-invdetail-grid">
          <DetailRow label="Client" value={invoice.client} />
          <DetailRow label="Issued" value={formatLongDate(invoice.issuedDate)} />
          <DetailRow label="Due" value={formatLongDate(invoice.dueDate)} />
          {invoice.status === 'paid' && invoice.paidDate && (
            <DetailRow label="Paid on" value={formatLongDate(invoice.paidDate)} />
          )}
          <div style={{ minWidth: 0 }}>
            <div className="cm-label">Case</div>
            <div className="cm-invdetail-v">
              {invoice.caseId ? <MatterLink caseId={invoice.caseId} label="Open case">{caseTitle ?? 'Open case'}</MatterLink> : 'Not linked to a case'}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div className="cm-label">{label}</div>
      <div className="cm-invdetail-v">{value}</div>
    </div>
  );
}
