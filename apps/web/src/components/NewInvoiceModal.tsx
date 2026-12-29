import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Select, DatePicker, validators } from '@lexdraft/ui';
import type { Invoice } from '@lexdraft/types';
import { useCreateInvoice, useUpdateInvoice } from '@/hooks/useInvoices';
import { useCases } from '@/hooks/useCases';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';
import { ClientAutocomplete } from './ClientAutocomplete';
import { MatterSelect } from './MatterSelect';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this invoice instead of raising a new one. */
  invoice?: Invoice | null;
  /** Pre-select this case for a new invoice (e.g. raised from a case page). */
  defaultCaseId?: string | null;
}

// "Overdue" is not offered: a pending invoice past its due date shows as
// overdue by itself (worked out by the server), and goes back to pending if
// the due date is moved forward.
type FormStatus = 'pending' | 'paid';
const STATUSES: FormStatus[] = ['pending', 'paid'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
function previewDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
function inDays(d: number): string {
  const x = new Date();
  x.setDate(x.getDate() + d);
  return x.toISOString().slice(0, 10);
}

export function NewInvoiceModal({ open, onClose, invoice = null, defaultCaseId = null }: Props) {
  const create = useCreateInvoice();
  const update = useUpdateInvoice();
  const showToast = useUIStore((s) => s.showToast);
  const editing = invoice !== null;
  const cases = useCases(undefined, { enabled: open });

  const placeholder = useMemo(() => {
    const t = new Date();
    return `INV-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
  }, [open]);

  const [invoiceNo, setInvoiceNo] = useState('');
  const [client, setClient] = useState('');
  const [caseId, setCaseId] = useState<string | null>(defaultCaseId);
  const [amount, setAmount] = useState<string>('');
  const [issuedDate, setIssuedDate] = useState<string>(todayIso());
  const [dueDate, setDueDate] = useState<string>(inDays(30));
  const [status, setStatus] = useState<FormStatus>('pending');
  const [amountTouched, setAmountTouched] = useState(false);
  const amountError =
    amountTouched && amount ? validators.positiveAmount(amount) : null;

  const reset = () => {
    setInvoiceNo('');
    setClient('');
    setCaseId(defaultCaseId);
    setAmount('');
    setIssuedDate(todayIso());
    setDueDate(inDays(30));
    setStatus('pending');
    setAmountTouched(false);
  };

  // Load the invoice being edited each time the form opens for it.
  useEffect(() => {
    if (!open) return;
    if (!invoice) {
      setCaseId(defaultCaseId);
      return;
    }
    setInvoiceNo(invoice.invoiceNo);
    setClient(invoice.client);
    setCaseId(invoice.caseId ?? null);
    setAmount(String(invoice.amountInr));
    setIssuedDate(invoice.issuedDate);
    setDueDate(invoice.dueDate);
    setStatus(invoice.status === 'paid' ? 'paid' : 'pending');
  }, [open, invoice, defaultCaseId]);

  const pickCase = (id: string | null) => {
    setCaseId(id);
    // Picking a case with the client still blank fills in that case's client.
    if (id && !client.trim()) {
      const c = (cases.data ?? []).find((m) => m.id === id);
      if (c?.client) setClient(c.client);
    }
  };

  const pending = create.isPending || update.isPending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(amount.replace(/[^0-9]/g, '')) || 0;
    const body = {
      invoiceNo: invoiceNo.trim() || placeholder,
      client: client.trim(),
      amountInr: amt,
      issuedDate,
      dueDate,
      status,
      caseId,
    };
    try {
      if (invoice) {
        // Send the case only when it changed, so an invoice whose case was
        // since deleted can still be edited without re-picking a case.
        const { caseId: _keep, ...rest } = body;
        const patch = caseId === (invoice.caseId ?? null) ? rest : body;
        const saved = await update.mutateAsync({ id: invoice.id, patch });
        showToast({ type: 'sage', text: `Invoice ${saved.invoiceNo} saved` });
      } else {
        const created = await create.mutateAsync(body);
        showToast({ type: 'sage', text: `Invoice ${created.invoiceNo} created` });
      }
      reset();
      onClose();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as Error).message
        ?? (editing ? 'Could not save the invoice' : 'Failed to create invoice');
      showToast({ type: 'vermillion', text: msg });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={editing ? 'Edit invoice' : 'New invoice'}
      title={editing ? `Edit ${invoice?.invoiceNo ?? 'invoice'}` : 'Issue an invoice'}
      description={editing ? undefined : 'Leave the invoice number blank to auto-generate one.'}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save changes' : 'Add invoice'}
          </button>
        </>
      }
    >
      <div className="form-row">
        <Field label="INVOICE NO." hint={editing ? undefined : 'Auto-generated if blank'} required={editing}>
          <input
            className="input mono"
            value={invoiceNo}
            onChange={(e) => setInvoiceNo(e.target.value)}
            placeholder={placeholder}
            required={editing}
          />
        </Field>
        <Field label="STATUS" required>
          <Select
            value={status}
            onChange={(v) => setStatus(v as FormStatus)}
            options={STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))}
          />
        </Field>
        <Field label="CLIENT" required wide>
          <ClientAutocomplete
            value={client}
            onChange={setClient}
            placeholder="Billed to (party name) - start typing to search clients"
            required
            autoFocus={!editing}
          />
        </Field>
        <Field label="CASE" hint="Optional. The invoice shows on that case's page" wide>
          <MatterSelect
            value={{ caseId, label: '' }}
            onChange={(next) => pickCase(next.caseId)}
            enabled={open}
          />
        </Field>
        <Field label="AMOUNT" hint="₹" required error={amountError}>
          <input
            className="input mono tabular"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => setAmountTouched(true)}
            placeholder="125000"
            required
            aria-invalid={!!amountError}
          />
        </Field>
        <Field label="ISSUED" required>
          <DatePicker value={issuedDate} onChange={setIssuedDate} />
        </Field>
        <Field label="DUE" required>
          <DatePicker value={dueDate} onChange={setDueDate} />
        </Field>
        {amount && Number(amount) > 0 && (
          <div className="cm-preview" aria-live="polite">
            <span className="cm-preview-figure">₹{Number(amount).toLocaleString('en-IN')}</span>
            <span className="cm-preview-note">
              {client.trim() ? `Billed to ${client.trim()}` : 'Billed'} · due {previewDate(dueDate)}
            </span>
          </div>
        )}
      </div>
    </Modal>
  );
}
