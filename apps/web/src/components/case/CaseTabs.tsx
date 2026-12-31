import { useNavigate } from 'react-router-dom';
import { belongsToMatter, expensesForMatter, invoicesForMatter } from '@/lib/matter-match';
import { EmptyState, Icon } from '@lexdraft/ui';
import { useState, type ReactNode } from 'react';
import type { MatterTimelineEvent, Task } from '@lexdraft/types';
import { FilingsList } from '@/components/efiling/FilingsList';
import { CaseFilingHistory } from '@/components/efiling/CaseFilingHistory';
import { ApplicationsPanel } from '@/components/ApplicationsPanel';
import { useLimitations } from '@/hooks/useLimitations';
import { useCan } from '@/hooks/useFirmAdmin';
import { useInvoices } from '@/hooks/useInvoices';
import { useCases } from '@/hooks/useCases';
import { NewInvoiceModal } from '@/components/NewInvoiceModal';
import { useExpenses } from '@/hooks/useExpenses';
import { AdjournHearingModal, type AdjournTarget } from '@/components/AdjournHearingModal';
import { NewLimitationModal } from '@/components/NewLimitationModal';

// =============================================================================
// The matter-scoped tabs of CaseDetailView: Hearings, Filings, Tasks &
// Deadlines, Billing. Each reads existing firm-wide data and narrows it to this
// matter. Tasks, limitations and expenses carry `caseId` (migration 0089);
// tasks and limitations without one fall back to the old title / CNR text
// match. Expenses count by `caseId` only (expensesForMatter), as in the
// profitability report. Invoices carry `caseId` (migration 0137); see
// invoicesForMatter for the ones without it.
// Styles: .cs-* in styles/chambers/case.css.
// =============================================================================

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

export { belongsToMatter };

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** An open task due before today (YYYY-MM-DD, device date) is overdue, as on
 *  Home and in Notifications (walk 17). Done or undated tasks never are. */
export function taskOverdue(due: string | null | undefined, done: boolean, today: string): boolean {
  return !done && /^\d{4}-\d{2}-\d{2}/.test(due ?? '') && (due as string).slice(0, 10) < today;
}

/** "2026-10-30" -> "30 Oct 2026"; anything else is shown as given. */
function fmtDay(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!m) return iso ?? '';
  return `${+m[3]!} ${MONTHS[+m[2]! - 1]} ${m[1]}`;
}

function SectionHead({ title, count, sub, action }: { title: string; count?: number; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="cs-card-head">
      <div className="cs-card-titles">
        <h2 className="cs-card-title">
          {title}
          {count !== undefined && <span className="cs-count" style={{ marginLeft: 10 }}>{count}</span>}
        </h2>
        {sub && <p className="cs-card-sub">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

// ---- Hearings ---------------------------------------------------------------

export function CaseHearingsTab({
  timeline, isLoading, onAddHearing, caseTitle = '',
}: { timeline: MatterTimelineEvent[] | undefined; isLoading: boolean; onAddHearing: () => void; caseTitle?: string }) {
  const today = localToday();
  const [adjourning, setAdjourning] = useState<AdjournTarget | null>(null);
  const onAdjourn = (h: MatterTimelineEvent) =>
    h.hearingId && setAdjourning({ id: h.hearingId, date: h.hearingDate ?? '', caseLabel: caseTitle });
  const hearings = (timeline ?? []).filter((e) => e.kind === 'hearing');
  const upcoming = hearings.filter((h) => h.at.slice(0, 10) >= today).sort((a, b) => a.at.localeCompare(b.at));
  const past = hearings.filter((h) => h.at.slice(0, 10) < today);

  const addBtn = (
    <button type="button" className="btn btn-primary btn-sm" onClick={onAddHearing}>
      <Icon name="plus" size={12} /> Add hearing
    </button>
  );

  if (isLoading) return <div className="card"><p className="cs-muted">Loading hearings…</p></div>;
  if (hearings.length === 0) {
    return (
      <EmptyState
        icon="causelist"
        title="No hearings yet"
        description="Add a hearing, or sync from eCourts to import the full hearing history."
        action={addBtn}
      />
    );
  }
  return (
    <div className="cs-tab-body">
      <section className="card">
        {/* iPhone hides this copy: the page header's "Add hearing date" is
            the same action, right above (walk 10). */}
        <SectionHead title="Upcoming" count={upcoming.length} sub="Posted dates for this matter, soonest first." action={<span className="cs-tab-add">{addBtn}</span>} />
        {upcoming.length === 0
          ? <p className="cs-muted">No upcoming hearing. Post the next date so it shows on the cause list.</p>
          : <HearingList rows={upcoming} today={today} onAdjourn={onAdjourn} />}
      </section>
      {past.length > 0 && (
        <section className="card">
          <SectionHead title="History" count={past.length} sub="What happened at each earlier hearing." />
          {/* Only the latest earlier hearing offers "Adjourned", to keep the history quiet. */}
          <HearingList rows={past} today={today} onAdjourn={onAdjourn} adjournFirstOnly />
        </section>
      )}
      <AdjournHearingModal target={adjourning} onClose={() => setAdjourning(null)} />
    </div>
  );
}

function HearingList({ rows, today, onAdjourn, adjournFirstOnly = false }: {
  rows: MatterTimelineEvent[];
  today: string;
  onAdjourn?: (h: MatterTimelineEvent) => void;
  adjournFirstOnly?: boolean;
}) {
  return (
    <ul className="cs-lines">
      {rows.map((h, i) => {
        const d = new Date(h.at);
        const isToday = h.at.slice(0, 10) === today;
        const canAdjourn = !!onAdjourn && !!h.hearingId && !h.adjournedTo && (!adjournFirstOnly || i === 0);
        return (
          <li key={h.id} className="cs-line">
            <span className={`adv-dateblock${isToday ? ' is-today' : ''}`} aria-hidden="true">
              <span className="adv-dateblock-m">{MONTHS[d.getMonth()]}</span>
              <span className="adv-dateblock-d">{d.getDate()}</span>
            </span>
            <span className="cs-line-main">
              <span className="cs-line-title">{h.title}</span>
              <span className="cs-line-sub">
                {d.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' })}
                {isToday ? ' · Today' : ''}
              </span>
              {h.body && <span className="cs-line-sub">{h.body}</span>}
            </span>
            {canAdjourn && (
              <span className="cs-line-end">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onAdjourn!(h)}
                  title="Record that this hearing was adjourned, and to which date"
                >
                  {/* An action, not a status: a bare "Adjourned" beside an upcoming hearing read as its state (walk 5). */}
                  Mark adjourned
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---- Filings ----------------------------------------------------------------

export function CaseFilingsTab({ caseId }: { caseId: string }) {
  const navigate = useNavigate();
  return (
    <div className="cs-tab-body">
      <section className="card">
        <SectionHead title="eFiling" />
        <FilingsList caseId={caseId} onOpen={(id) => navigate(`/app/efiling?filing=${encodeURIComponent(id)}`)} />
      </section>
      {/* Status, history, payments and saved documents of each filing - including
          what DifAi read from filing.ecourts.gov.in (portal -> DifAi sync). */}
      <CaseFilingHistory caseId={caseId} frame={(body) => <section className="card"><SectionHead title="Filing history" />{body}</section>} />
      {/* Interim applications, appeals, execution, review, bail - each with its
          own status lifecycle. */}
      <ApplicationsPanel caseId={caseId} />
    </div>
  );
}

// ---- Tasks & deadlines ------------------------------------------------------

export function CaseWorkTab({
  caseId, title, cnr, court = '', tasks, tasksLoading, onAddTask,
}: {
  caseId: string;
  title: string;
  cnr: string;
  court?: string;
  tasks: Task[];
  tasksLoading: boolean;
  onAddTask: () => void;
}) {
  const navigate = useNavigate();
  // Free accounts can have the limitation tracker switched off.
  const canLimitation = useCan('limitation.use');
  const canAddDeadline = useCan('matter.create');
  const [addDeadline, setAddDeadline] = useState(false);
  const limitations = useLimitations({ enabled: canLimitation });
  const mine = (limitations.data ?? [])
    .filter((l) => belongsToMatter({ caseId: l.caseId, label: l.caseLabel, cnr: l.cnr }, { id: caseId, title, cnr }))
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const open = tasks.filter((t) => t.column !== 'done');
  const done = tasks.filter((t) => t.column === 'done');

  return (
    <div className="case-body split-2-wide" style={{ gap: 24 }}>
      <section className="card">
        <SectionHead
          title="Tasks"
          count={open.length}
          sub={done.length > 0 ? `${done.length} done` : 'Also on the firm Tasks board.'}
          action={
            <button type="button" className="btn btn-primary btn-sm" onClick={onAddTask}>
              <Icon name="plus" size={12} /> Add task
            </button>
          }
        />
        {tasksLoading ? (
          <p className="cs-muted">Loading tasks…</p>
        ) : tasks.length === 0 ? (
          <EmptyState variant="inline" title="No tasks" description="Things to do on this case appear here and on the Tasks board." />
        ) : (
          <ul className="cs-lines">
            {[...open, ...done].map((t) => {
              const isDone = t.column === 'done';
              return (
                <li key={t.id} className={`cs-line${isDone ? ' is-done' : ''}`}>
                  <span className="cs-line-icon" aria-hidden="true"><Icon name={isDone ? 'check' : 'tasks'} size={14} /></span>
                  <span className="cs-line-main">
                    <span className="cs-line-title">{t.title}</span>
                    <span className="cs-line-sub">Due {fmtDay(t.due)} · {t.assigneeName ?? t.assignee}</span>
                  </span>
                  {isDone && <span className="cs-status is-quiet">Done</span>}
                  {/* Home and Notifications call it overdue too (walk 17). */}
                  {taskOverdue(t.due, isDone, localToday()) && <span className="cs-status is-ink">Overdue</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {canLimitation && <section className="card">
        <SectionHead
          title="Limitation deadlines"
          count={mine.length}
          action={
            <span style={{ display: 'inline-flex', gap: 8 }}>
              {canAddDeadline && (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setAddDeadline(true)}>
                  <Icon name="plus" size={12} /> Add deadline
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={() => navigate('/app/limitation')}>Open tracker</button>
            </span>
          }
        />
        {canAddDeadline && (
          <NewLimitationModal
            open={addDeadline}
            onClose={() => setAddDeadline(false)}
            forCase={{ id: caseId, title, cnr, court }}
          />
        )}
        {limitations.isLoading ? (
          <p className="cs-muted">Loading deadlines…</p>
        ) : mine.length === 0 ? (
          <EmptyState
            variant="inline"
            title="No deadlines tracked"
            description={canAddDeadline
              ? 'Use Add deadline, or the calculator in the Limitation tracker, to track one for this case.'
              : 'Deadlines tracked for this case appear here.'}
          />
        ) : (
          <ul className="cs-lines">
            {mine.map((l) => (
              <li key={l.id} className="cs-line">
                <span
                  className={`cs-urgency ${l.daysRemaining <= 7 ? 'is-near' : l.daysRemaining <= 30 ? '' : 'is-far'}`}
                  aria-hidden="true"
                />
                <span className="cs-line-main">
                  <span className="cs-line-title">{l.filingType}</span>
                  <span className="cs-line-sub">{l.forum ? `${l.forum} · ` : ''}due {fmtDay(l.deadline)}</span>
                </span>
                <span className="cs-line-end">
                  <span className="cs-days">
                    {l.daysRemaining < 0 ? -l.daysRemaining : l.daysRemaining}
                    <small>{l.daysRemaining < 0 ? 'days overdue' : 'days left'}</small>
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  );
}

// ---- Billing ----------------------------------------------------------------

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export function CaseBillingTab({ caseId, title, client }: { caseId: string; title: string; client: string }) {
  const navigate = useNavigate();
  const invoices = useInvoices();
  const expenses = useExpenses();
  const cases = useCases();
  const canInvoice = useCan('billing.invoice');
  const [newInvoice, setNewInvoice] = useState(false);
  // Live cases of this client (the list holds live cases only). Until it has
  // loaded, count this one alone - and show no unlinked invoices.
  const clientCaseCount = cases.data
    ? cases.data.filter((c) => client && norm(c.client) === norm(client)).length
    : 2;
  const { mine: clientInvoices, unlinkedElsewhere } = invoicesForMatter(
    invoices.data ?? [], { id: caseId, client }, clientCaseCount,
  );
  const matterExpenses = expensesForMatter(expenses.data ?? [], caseId);
  const outstanding = clientInvoices.filter((i) => i.status !== 'paid').reduce((s, i) => s + i.amountInr, 0);
  const unbilled = matterExpenses.filter((e) => e.billable && e.status !== 'billed').reduce((s, e) => s + e.amountInr, 0);
  const spent = matterExpenses.reduce((s, e) => s + e.amountInr, 0);
  const loading = invoices.isLoading || expenses.isLoading;

  return (
    <div className="cs-tab-body">
      <div className="cs-money" aria-label="Billing summary">
        <div className="cs-money-tile">
          <span className="cs-count">Outstanding</span>
          <span className="cs-figure">{loading ? '…' : inr(outstanding)}</span>
          <div className="cs-money-note">Unpaid invoices for this case</div>
        </div>
        <div className="cs-money-tile">
          <span className="cs-count">Not yet billed</span>
          <span className="cs-figure">{loading ? '…' : inr(unbilled)}</span>
          <div className="cs-money-note">Billable expenses on this matter</div>
        </div>
        <div className="cs-money-tile">
          <span className="cs-count">Spent on matter</span>
          <span className="cs-figure">{loading ? '…' : inr(spent)}</span>
          <div className="cs-money-note">{matterExpenses.length} {matterExpenses.length === 1 ? 'expense' : 'expenses'} logged</div>
        </div>
      </div>

      <div className="case-body split-2-wide" style={{ gap: 24 }}>
        <section className="card">
          <SectionHead
            title="Invoices for this case"
            count={clientInvoices.length}
            sub={unlinkedElsewhere > 0 ? (
              <>
                {unlinkedElsewhere} {unlinkedElsewhere === 1 ? 'invoice' : 'invoices'} for {client || 'this client'} {unlinkedElsewhere === 1 ? 'is' : 'are'} not
                linked to a case, so {unlinkedElsewhere === 1 ? 'it is' : 'they are'} not shown here. Open {unlinkedElsewhere === 1 ? 'it' : 'each one'} in
                Invoices and pick the case.
              </>
            ) : undefined}
            action={(
              <span style={{ display: 'inline-flex', gap: 8 }}>
                {canInvoice && <button type="button" className="btn btn-sm" onClick={() => setNewInvoice(true)}>New invoice</button>}
                <button type="button" className="btn btn-sm" onClick={() => navigate('/app/invoices')}>All invoices</button>
              </span>
            )}
          />
          {canInvoice && <NewInvoiceModal open={newInvoice} onClose={() => setNewInvoice(false)} defaultCaseId={caseId} />}
          {invoices.isLoading ? <p className="cs-muted">Loading invoices…</p> : clientInvoices.length === 0 ? (
            <EmptyState variant="inline" title="No invoices for this case" />
          ) : (
            <ul className="cs-lines">
              {clientInvoices.map((i) => (
                <li key={i.id} className="cs-line">
                  <span className="cs-line-main">
                    <span className="cs-code">{i.invoiceNo}</span>
                    <span className="cs-line-sub">Issued {fmtDay(i.issuedDate)} · due {fmtDay(i.dueDate)}</span>
                  </span>
                  <span className="cs-line-end">
                    <span className="cs-figure" style={{ fontSize: 18 }}>{inr(i.amountInr)}</span>
                    <span className={`cs-status ${i.status === 'paid' ? 'is-quiet' : i.status === 'overdue' ? 'is-ink' : 'is-strong'}`}>
                      {i.status}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <SectionHead
            title="Expenses for this case"
            count={matterExpenses.length}
            action={<button type="button" className="btn btn-sm" onClick={() => navigate('/app/expenses')}>All expenses</button>}
          />
          {expenses.isLoading ? <p className="cs-muted">Loading expenses…</p> : matterExpenses.length === 0 ? (
            <EmptyState variant="inline" title="No expenses logged" description="Court fees, stamp paper, travel and clerkage logged against this matter appear here." />
          ) : (
            <ul className="cs-lines">
              {matterExpenses.map((e) => (
                <li key={e.id} className="cs-line">
                  <span className="cs-line-main">
                    <span className="cs-line-title">{e.description}</span>
                    <span className="cs-line-sub">{fmtDay(e.date)} · {e.category}{e.billable ? ' · billable' : ''}</span>
                  </span>
                  <span className="cs-line-end">
                    <span className="cs-figure" style={{ fontSize: 16 }}>{inr(e.amountInr)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
