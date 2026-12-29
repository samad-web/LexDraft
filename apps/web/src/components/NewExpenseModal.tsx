import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MatterCombobox } from '@/components/MatterCombobox';
import { Select, DatePicker, validators } from '@lexdraft/ui';
import type { Expense, ExpenseStatus } from '@lexdraft/types';
import { useCreateExpense, useUpdateExpense } from '@/hooks/useExpenses';
import { useUIStore } from '@/store/ui';
import { Modal, Field } from './Modal';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this expense instead of logging a new one. */
  expense?: Expense | null;
}

const STATUSES: ExpenseStatus[] = ['pending', 'approved', 'billed'];
const CATEGORIES = ['Court fees', 'Travel', 'Photocopy', 'Process serving', 'Stationery', 'Other'];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function NewExpenseModal({ open, onClose, expense = null }: Props) {
  const create = useCreateExpense();
  const update = useUpdateExpense();
  const editing = expense !== null;
  const showToast = useUIStore((s) => s.showToast);

  const placeholder = useMemo(() => {
    const t = new Date();
    return `EXP-${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}-${Math.floor(1000 + Math.random() * 9000)}`;
  }, [open]);

  const [expenseNo, setExpenseNo] = useState('');
  const [date, setDate] = useState<string>(todayIso());
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]!);
  const [caseLabel, setCaseLabel] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [status, setStatus] = useState<ExpenseStatus>('pending');
  const [reimbursable, setReimbursable] = useState(false);
  const [billable, setBillable] = useState(true);
  const [amountTouched, setAmountTouched] = useState(false);
  const amountError =
    amountTouched && amount ? validators.positiveAmount(amount) : null;

  const reset = () => {
    setExpenseNo('');
    setDate(todayIso());
    setDescription('');
    setCategory(CATEGORIES[0]!);
    setCaseLabel('');
    setAmount('');
    setStatus('pending');
    setReimbursable(false);
    setBillable(true);
    setAmountTouched(false);
  };

  // Load the expense being edited each time the form opens for it.
  useEffect(() => {
    if (!open || !expense) return;
    setExpenseNo(expense.expenseNo);
    setDate(expense.date);
    setDescription(expense.description);
    setCategory(expense.category);
    setCaseLabel(expense.caseLabel);
    setAmount(String(expense.amountInr));
    setStatus(expense.status);
    setReimbursable(expense.reimbursable);
    setBillable(expense.billable);
  }, [open, expense]);

  const pending = create.isPending || update.isPending;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(amount.replace(/[^0-9]/g, '')) || 0;
    try {
      const body = {
        expenseNo: expenseNo.trim() || placeholder,
        date,
        description: description.trim(),
        category,
        caseLabel: caseLabel.trim(),
        amountInr: amt,
        status,
        reimbursable,
        billable,
      };
      if (expense) {
        const saved = await update.mutateAsync({ id: expense.id, patch: body });
        showToast({ type: 'sage', text: `Expense ${saved.expenseNo} saved` });
      } else {
        const created = await create.mutateAsync(body);
        showToast({ type: 'sage', text: `Expense ${created.expenseNo} logged` });
      }
      reset();
      onClose();
    } catch (err) {
      const msg =
        (err as { response?: { data?: { error?: string } }; message?: string })?.response?.data?.error
        ?? (err as Error).message
        ?? (editing ? 'Could not save the expense' : 'Failed to log expense');
      showToast({ type: 'vermillion', text: msg });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      eyebrow={editing ? 'Edit expense' : 'Log expense'}
      title={editing ? 'Edit disbursement' : 'Record a disbursement'}
      description={editing ? undefined : 'Leave the reference blank to auto-generate one.'}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? 'Saving…' : editing ? 'Save changes' : 'Log expense'}
          </button>
        </>
      }
    >
      <div className="form-row">
        <Field label="REFERENCE" hint="Auto-generated if blank">
          <input
            className="input mono"
            value={expenseNo}
            onChange={(e) => setExpenseNo(e.target.value)}
            placeholder={placeholder}
          />
        </Field>
        <Field label="DATE" required>
          <DatePicker value={date} onChange={setDate} />
        </Field>
        <Field label="DESCRIPTION" required wide>
          <input
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Court fees for filing of plaint"
            required
            autoFocus
          />
        </Field>
        <Field label="CATEGORY" required>
          <Select
            value={category}
            onChange={setCategory}
            options={(CATEGORIES.includes(category) ? CATEGORIES : [...CATEGORIES, category]).map((c) => ({ value: c, label: c }))}
          />
        </Field>
        <Field label="CASE" hint="Optional">
          <MatterCombobox value={caseLabel} onChange={setCaseLabel} placeholder="Tag to a case" />
        </Field>
        <Field label="AMOUNT" hint="₹" required error={amountError}>
          <input
            className="input mono tabular"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))}
            onBlur={() => setAmountTouched(true)}
            placeholder="2500"
            required
            aria-invalid={!!amountError}
          />
        </Field>
        <Field label="STATUS" required>
          <Select
            value={status}
            onChange={(v) => setStatus(v as ExpenseStatus)}
            options={STATUSES.map((s) => ({ value: s, label: s.charAt(0).toUpperCase() + s.slice(1) }))}
          />
        </Field>
        <div className="cm-checks">
          <label className="cm-check">
            <input
              type="checkbox"
              checked={reimbursable}
              onChange={(e) => setReimbursable(e.target.checked)}
            />
            <span>Reimbursable</span>
          </label>
          <label className="cm-check">
            <input
              type="checkbox"
              checked={billable}
              onChange={(e) => setBillable(e.target.checked)}
            />
            <span>Billable</span>
          </label>
        </div>
      </div>
    </Modal>
  );
}
