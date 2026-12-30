// Plain-English audit log (admin UX review 2026-12-29): action keys such as
// `firm.complimentary.grant` become "Free account given", and the payload is
// shown as "Key: value" lines instead of raw JSON.

const ACTION_LABELS: Record<string, string> = {
  'firm.create': 'Firm created',
  'firm.update': 'Firm details changed',
  'firm.suspend': 'Firm suspended',
  'firm.reactivate': 'Firm reactivated',
  'firm.delete': 'Firm deleted',
  'firm.plan.update': 'Plan changed',
  'firm.plan_updated': 'Plan changed',
  'firm.plan.extend': 'Plan extended',
  'firm.flags.update': 'Features switched',
  'firm.branding.update': 'Branding changed',
  'firm.credits.grant': 'AI credits given',
  'firm.credits_granted': 'AI credits given',
  'firm.ai.paused': 'AI paused for firm',
  'firm.ai.resumed': 'AI resumed for firm',
  'firm.custom_plan.set': 'Custom plan set',
  'firm.land_records.set': 'Land records access changed',
  'firm.case_visibility.set': 'Case visibility changed',
  'firm.complimentary.grant': 'Free account given',
  'firm.complimentary_granted': 'Free account given',
  'firm.complimentary.update': 'Free account changed',
  'firm.complimentary.end': 'Free account ended',
  'firm.internal': 'Marked internal / test',
  'lead.internal': 'Lead marked internal / test',
  'demo.internal': 'Demo booking marked internal / test',
  // Review round 5.
  'demo.status': 'Demo booking status changed',
  'user.update': 'User details changed',
  'user.suspend': 'User suspended',
  'user.suspended': 'User suspended',
  'user.reactivate': 'User reactivated',
  'user.delete': 'User deleted',
  'user.password_reset': 'Password reset',
  'user.mfa.reset': 'Two-step login reset',
  'user.mfa.disable': 'Two-step login turned off',
  'user.impersonate.start': 'Signed in as user',
  'user.impersonate.end': 'Stopped signing in as user',
  'admin.impersonate_start': 'Signed in as user',
  'user.credit_cap.set': 'User credit limit set',
  'superadmin.grant': 'Admin access given',
  'superadmin.revoke': 'Admin access removed',
  'template.create': 'Document template added',
  'template.update': 'Document template changed',
  'template.delete': 'Document template deleted',
  'free_plan.switch.update': 'Free launch switch changed',
  'invoice.whatsapp.resend': 'Invoice sent again on WhatsApp',
  'legal_pack.resend': 'Terms and privacy email sent again',
  'platform.land_records.set': 'Land records access changed (all firms)',
  'platform.ai.paused': 'AI paused for everyone',
  'platform.ai.resumed': 'AI resumed for everyone',
  'platform.ai_spend.settings': 'AI spend limits changed',
  'platform.meta_ads.settings': 'Meta ads settings changed',
  'sales.lead.create': 'Lead added',
  'sales.lead.update': 'Lead changed',
  'sales.lead.delete': 'Lead deleted',
  'sales.stage': 'Lead moved to a new stage',
  'sales.message.send': 'WhatsApp message sent',
  // Review round 5: a call logged on the lead (payload outcome).
  'sales.contact.log': 'Call logged',
  'sales.rule.create': 'Automation added',
  'sales.rule.update': 'Automation changed',
  'sales.rule.delete': 'Automation deleted',
  'sales.template.create': 'WhatsApp template added',
  'sales.template.update': 'WhatsApp template changed',
  'sales.template.delete': 'WhatsApp template deleted',
  'sales.template.test': 'WhatsApp template test sent',
  'sales.template.submit': 'WhatsApp template sent to Meta',
  'sales.flow.create': 'WhatsApp flow added',
  'sales.flow.update': 'WhatsApp flow changed',
  'sales.flow.delete': 'WhatsApp flow deleted',
  'sales.flow.start': 'WhatsApp flow switched on',
  'sales.flow.stop': 'WhatsApp flow switched off',
  'sales.settings.update': 'Sales settings changed',
  'sales.flow.test': 'WhatsApp flow test sent',
  'sales.phone.reveal': 'Lead phone number opened',
  'sales.staff.create': 'Sales team member added',
  'sales.staff.update': 'Sales team member changed',
  'sales.staff.invite': 'Sales team invite sent',
  'sales.staff.pause': 'Sales team member paused',
  'sales.staff.resume': 'Sales team member resumed',
  'sales.staff.remove': 'Sales team member removed',
};

/**
 * The action filter's choices: one per plain-English label, sorted by label.
 * Where two keys share a label (an old and a new spelling), the canonical
 * dotted key wins: most dots, then the shorter key ("user.suspend" over
 * "user.suspended", "firm.plan.update" over "firm.plan_updated").
 */
export function auditActionOptions(): Array<[key: string, label: string]> {
  const byLabel = new Map<string, string>();
  const dots = (k: string) => k.split('.').length;
  for (const [key, label] of Object.entries(ACTION_LABELS)) {
    const have = byLabel.get(label);
    if (!have || dots(key) > dots(have) || (dots(key) === dots(have) && key.length < have.length)) byLabel.set(label, key);
  }
  return [...byLabel.entries()]
    .map(([label, key]): [string, string] => [key, label])
    .sort((a, b) => a[1].localeCompare(b[1], 'en'));
}

const WORD_FIX: Record<string, string> = { mfa: 'two-step login', ai: 'AI', otp: 'OTP', gst: 'GST', id: 'ID', whatsapp: 'WhatsApp', pdf: 'PDF', url: 'URL' };

function words(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => WORD_FIX[w.toLowerCase()] ?? w.toLowerCase())
    .join(' ');
}

const VERBS: Record<string, string> = {
  create: 'added', update: 'changed', delete: 'deleted', restore: 'restored', remove: 'removed',
  add: 'added', set: 'set', send: 'sent', sent: 'sent', viewed: 'viewed', updated: 'changed',
};

function capitalise(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** The internal / test switches: one action key for both ways, the payload's `internal` says which. */
const INTERNAL_SWITCH: Record<string, { on: string; off: string }> = {
  'firm.internal': { on: 'Marked internal / test', off: 'Removed internal / test mark' },
  'lead.internal': { on: 'Lead marked internal / test', off: 'Lead: removed internal / test mark' },
  'demo.internal': { on: 'Demo booking marked internal / test', off: 'Demo booking: removed internal / test mark' },
};

/** Stored enum values shown as words in audit details and labels (call outcomes, demo statuses). */
export const AUDIT_VALUE_WORDS: Record<string, string> = {
  spoke: 'Spoke to them', call_back: 'Asked us to call back', not_interested: 'Not interested',
  no_answer: 'No answer', busy: 'Busy / cut the call', wrong_number: 'Wrong number',
  new: 'New', contacted: 'Contacted', demoed: 'Demo done', won: 'Won', lost: 'Lost', missed: 'Missed',
};

/** "firm.complimentary.grant" → "Free account given"; unknown keys read as words. Pass the
 *  payload so a switch that goes both ways (firm / lead / demo internal) reads the right way. */
export function auditActionLabel(action: string, payload?: Record<string, unknown> | null): string {
  const sw = INTERNAL_SWITCH[action];
  if (sw && payload && typeof payload.internal === 'boolean') return payload.internal ? sw.on : sw.off;
  // Review round 5: "Call logged: No answer", "Demo booking set to Demo done".
  if (action === 'sales.contact.log' && payload && typeof payload.outcome === 'string') {
    return `Call logged: ${AUDIT_VALUE_WORDS[payload.outcome] ?? words(payload.outcome)}`;
  }
  if (action === 'demo.status' && payload && typeof payload.status === 'string') {
    return `Demo booking set to ${AUDIT_VALUE_WORDS[payload.status] ?? words(payload.status)}`;
  }
  const known = ACTION_LABELS[action];
  if (known) return known;
  // Fallback: "case.create" → "Case added", "firm.notes_added" → "Firm: notes added".
  const [head, ...rest] = action.split('.');
  if (!rest.length) return capitalise(words(action));
  const last = rest[rest.length - 1]!;
  const verb = VERBS[last];
  if (verb) return capitalise(`${words([head, ...rest.slice(0, -1)].join(' '))} ${verb}`);
  return `${capitalise(words(head!))}: ${words(rest.join(' '))}`;
}

const TARGET_LABELS: Record<string, string> = {
  firm: 'Firm', user: 'User', template: 'Document template', platform: 'Whole platform',
  case: 'Case', client: 'Client', invoice: 'Invoice', lead: 'Lead', hearing: 'Hearing', document: 'Document',
  limitation: 'Limitation', expense: 'Expense', case_note: 'Case note', title_report: 'Title report',
  demo_request: 'Demo booking',
};

export function auditTargetLabel(targetType: string): string {
  return TARGET_LABELS[targetType] ?? capitalise(words(targetType));
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return v.toLocaleString('en-IN');
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.length === 0 ? '-' : v.map(formatValue).join(', ');
  return JSON.stringify(v);
}

/**
 * Payload → "Key: value" lines, nested objects flattened as "Parent › key".
 * Ids (keys ending in Id / _id) go last; the lines are capped so one huge
 * request body does not take over the page.
 */
export function auditPayloadLines(payload: Record<string, unknown> | null | undefined, max = 30): { key: string; value: string }[] {
  if (!payload || typeof payload !== 'object') return [];
  const out: { key: string; value: string; isId: boolean }[] = [];
  const walk = (obj: Record<string, unknown>, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix} › ${capitalise(words(k))}` : capitalise(words(k));
      if (v && typeof v === 'object' && !Array.isArray(v) && depth < 2) walk(v as Record<string, unknown>, key, depth + 1);
      else {
        // A stage key ("DEMO_BOOKED") reads as words ("Demo booked").
        const value = /^(stage|from|to)$/i.test(k) && typeof v === 'string' && /^[A-Z][A-Z_]*$/.test(v)
          ? capitalise(v.toLowerCase().replace(/_/g, ' '))
          // A call outcome / demo status key ("no_answer", "demoed") reads as words.
          : /^(outcome|status|before)$/i.test(k) && typeof v === 'string' && AUDIT_VALUE_WORDS[v]
            ? AUDIT_VALUE_WORDS[v]!
            : formatValue(v);
        out.push({ key, value, isId: /(^id$|Id$|_id$)/.test(k) });
      }
    }
  };
  walk(payload, '', 0);
  const sorted = [...out.filter((l) => !l.isId), ...out.filter((l) => l.isId)];
  return sorted.slice(0, max).map(({ key, value }) => ({ key, value }));
}

/** One-line preview of the payload for the collapsed row. */
export function auditPayloadSummary(payload: Record<string, unknown> | null | undefined): string {
  const lines = auditPayloadLines(payload, 3);
  return lines.map((l) => `${l.key}: ${l.value}`).join(' · ');
}
