import { useCredits } from '@/hooks/useCredits';
import { isNativeApp } from '@/lib/google';
import { NATIVE_COPY } from '@/lib/play-policy';

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '').replace('.5', '½').replace(/^0½$/, '½'));

/**
 * The meter line, adding up on its face (iPhone check 2026-12-30: "190 credits
 * left · 10 of 150 used this month" hid the 50 Brief Pack credits):
 *   no extra credits  "140 credits left · 10 of 150 used this month · resets 1 Jan"
 *   with extra        "190 credits left (140 left of 150 this month + 50 extra) · resets 1 Jan"
 *   compact           "190 credits left · 10 used this month"
 */
export function creditMeterLabel(
  d: { balance: number; allowance: number; usedThisCycle: number; topup: number; resetsAt: string | null },
  compact = false,
): string {
  const left = `${fmt(d.balance)} credit${d.balance === 1 ? '' : 's'} left`;
  if (compact) return `${left} · ${fmt(d.usedThisCycle)} used this month`;
  // No-break space before the dot: a wrapped label never starts a line with
  // "· resets 1 Jan" (walk 11, Billing).
  const reset = d.resetsAt ? `\u00a0· resets ${shortDate(d.resetsAt).replace(/ /g, '\u00a0')}` : '';
  if (d.topup > 0) {
    const monthLeft = Math.max(0, d.allowance - d.usedThisCycle);
    // "138½ of 150 this month": "138½ of this month's 150 + 50 extra" read as 138½ of 200 (walk 14).
    return `${left} (${fmt(monthLeft)} left of ${fmt(d.allowance)} this month + ${fmt(d.topup)} extra)${reset}`;
  }
  return `${left} · ${fmt(d.usedThisCycle)} of ${fmt(d.allowance)} used this month${reset}`;
}

/**
 * The credit meter, with a notice
 * at 80% and at 100% of the month's credits. Advocates only ever see credits.
 * Shown on the plan page and in the composer, including in the Android app
 * (it has no buy buttons, so the notice never says "upgrade" there).
 */
export function CreditMeter({ compact = false }: { compact?: boolean }) {
  const { data } = useCredits();
  if (!data || data.unlimited) return null;
  const total = data.allowance + data.topup;
  if (total <= 0 && data.balance <= 0) {
    return (
      <div className={`cm-meter${compact ? ' cm-meter--compact' : ''}`}>
        <div className="cm-meter-row"><span>{isNativeApp() ? NATIVE_COPY.noCredits : 'No AI credits yet. They are added as soon as your plan is paid.'}</span></div>
      </div>
    );
  }
  const usedPct = data.allowance > 0 ? Math.min(100, Math.round((data.usedThisCycle / data.allowance) * 100)) : 100;
  const label = creditMeterLabel(data, compact);
  // Share of all this cycle's credits (plan + extra) still left. The scale
  // is at least the balance (an older grant can outlive a 0 allowance) and
  // never 0 (a valid progressbar range).
  const left = Number.isFinite(data.balance) ? Math.max(0, data.balance) : 0;
  const scale = Math.max(Number.isFinite(total) ? total : 0, left, 1);
  const leftPct = Math.min(100, Math.round((left / scale) * 100));
  return (
    <div className={`cm-meter${compact ? ' cm-meter--compact' : ''}`}>
      <div className="cm-meter-row">
        <span>{label}</span>
      </div>
      {/* The bar shows what is LEFT of this month's credits, like the label
          that leads with "N credits left" (a nearly empty "used" bar read as
          nearly out, walk 10). */}
      <div
        className="cm-meter-track"
        role="progressbar"
        aria-label="AI credits left"
        aria-valuemin={0}
        aria-valuemax={scale}
        aria-valuenow={left}
        aria-valuetext={label}
      >
        <span className="cm-meter-fill" style={{ width: `${leftPct}%` }} />
      </div>
      {!compact && usedPct >= 80 && (
        <p className="cm-meter-note" role="status">
          {data.balance <= 0
            ? `Your AI credits are over.${data.resetsAt ? ` Plan credits renew on ${shortDate(data.resetsAt)}.` : ''}${isNativeApp() ? '' : ' Buy credits in Plan & Billing to keep drafting now.'}`
            : usedPct >= 100
              ? `This month's credits are used up; ${fmt(data.balance)} Brief Pack credit${data.balance === 1 ? '' : 's'} left.`
              : `${fmt(data.balance)} credit${data.balance === 1 ? '' : 's'} left this month.`}
        </p>
      )}
    </div>
  );
}
