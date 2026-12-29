import type { SalesMeeting, SalesMeetingMode, SalesMeetingOutcome, SalesOutcomeInput, SalesStage, SalesTemperature } from '@lexdraft/types';
import { fromLocalInput, toLocalInput } from './format';

// The after-meeting form (SalesMeetingOutcome in packages/types/src/sales-team.ts).
// The form keeps text values; outcomeInput() checks them the way the API
// does and builds the request.

export type Courts = NonNullable<SalesMeetingOutcome['courts']>[number];
export type CurrentTool = NonNullable<SalesMeetingOutcome['currentTool']>;
type YesNo = '' | 'yes' | 'no';

export interface OutcomeDraft {
  held: '' | SalesMeetingOutcome['held'];
  mode: '' | SalesMeetingMode;
  interest: '' | SalesTemperature;
  nextStep: string;
  nextStepAt: string;
  advocates: string;
  juniors: string;
  clerks: string;
  objection: string;
  consentAsked: YesNo;
  consentGiven: YesNo;
  /** '' = keep the stage. */
  stage: '' | SalesStage;
  lostReason: string;
  rescheduleTo: string;
  // More details (optional)
  decisionMakerPresent: YesNo;
  courts: Courts[];
  practiceArea: string;
  draftingLanguage: string;
  firstDocument: string;
  currentTool: '' | CurrentTool;
  accountCreated: YesNo;
  paid: YesNo;
  trialRequested: YesNo;
  travelKm: string;
  notes: string;
}

export const CLOSING_STAGES: SalesStage[] = ['WON', 'LOST', 'DISQUALIFIED'];

export function blankOutcome(meeting: Pick<SalesMeeting, 'mode'>): OutcomeDraft {
  return {
    held: '', mode: meeting.mode, interest: '', nextStep: '', nextStepAt: '', advocates: '', juniors: '', clerks: '',
    objection: '', consentAsked: '', consentGiven: '', stage: '', lostReason: '', rescheduleTo: '',
    decisionMakerPresent: '', courts: [], practiceArea: '', draftingLanguage: '', firstDocument: '', currentTool: '',
    accountCreated: '', paid: '', trialRequested: '', travelKm: '', notes: '',
  };
}

/** Prefill from a saved outcome (editing a form already sent). */
export function draftFrom(meeting: SalesMeeting): OutcomeDraft {
  const o = meeting.outcome;
  const d = blankOutcome(meeting);
  if (!o) return d;
  const yn = (v: boolean | undefined): YesNo => (v === undefined ? '' : v ? 'yes' : 'no');
  return {
    ...d, held: o.held, mode: o.mode, interest: o.interest, nextStep: o.nextStep, nextStepAt: toLocalInput(o.nextStepAt),
    advocates: String(o.officeSize.advocates), juniors: String(o.officeSize.juniors), clerks: String(o.officeSize.clerks),
    objection: o.objection, consentAsked: yn(o.consentAsked), consentGiven: yn(o.consentGiven),
    decisionMakerPresent: yn(o.decisionMakerPresent), courts: o.courts ?? [], practiceArea: o.practiceArea ?? '',
    draftingLanguage: o.draftingLanguage ?? '', firstDocument: o.firstDocument ?? '', currentTool: o.currentTool ?? '',
    accountCreated: yn(o.accountCreated), paid: yn(o.paid), trialRequested: yn(o.trialRequested),
    travelKm: o.travelKm === undefined ? '' : String(o.travelKm), notes: o.notes ?? '',
  };
}

export type OutcomeErrors = Partial<Record<keyof OutcomeDraft | 'officeSize', string>>;

const count = (v: string): number | null => {
  if (v.trim() === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : null;
};

/** Checks the draft. No errors = ready to send. */
export function validateOutcome(d: OutcomeDraft, now = Date.now()): OutcomeErrors {
  const e: OutcomeErrors = {};
  if (!d.held) e.held = 'Say whether the meeting happened.';
  if (!d.mode) e.mode = 'Pick how you met.';
  if (!d.interest) e.interest = 'Pick hot, warm or cold.';
  if (!d.nextStep.trim()) e.nextStep = 'Write the next step.';
  const closing = !!d.stage && CLOSING_STAGES.includes(d.stage);
  if (!closing) {
    const at = fromLocalInput(d.nextStepAt);
    if (!at) e.nextStepAt = 'Pick the date of the next step.';
    else if (new Date(at).getTime() < now - 5 * 60_000) e.nextStepAt = 'The next step must be in the future.';
  }
  if (count(d.advocates) === null || count(d.juniors) === null || count(d.clerks) === null) {
    e.officeSize = 'Fill in the office size (0 if none).';
  }
  if (!d.objection) e.objection = 'Pick the main objection, or “None”.';
  if (!d.consentAsked) e.consentAsked = 'Say whether you asked for WhatsApp consent.';
  else if (d.consentAsked === 'yes' && !d.consentGiven) e.consentGiven = 'Say whether they agreed.';
  if (d.held === 'rescheduled' && !fromLocalInput(d.rescheduleTo)) e.rescheduleTo = 'Pick the new meeting time.';
  if ((d.stage === 'LOST' || d.stage === 'DISQUALIFIED') && !d.lostReason.trim()) e.lostReason = 'Say why the deal was lost.';
  if (d.travelKm.trim() && !(Number(d.travelKm) >= 0)) e.travelKm = 'Use a number of kilometres.';
  return e;
}

/** The request body, or null when the draft has errors. */
export function outcomeInput(d: OutcomeDraft, now = Date.now()): SalesOutcomeInput | null {
  if (Object.keys(validateOutcome(d, now)).length) return null;
  const closing = !!d.stage && CLOSING_STAGES.includes(d.stage);
  const yes = (v: YesNo) => v === 'yes';
  const outcome: SalesMeetingOutcome = {
    held: d.held as SalesMeetingOutcome['held'],
    mode: d.mode as SalesMeetingMode,
    interest: d.interest as SalesTemperature,
    nextStep: d.nextStep.trim(),
    nextStepAt: closing ? fromLocalInput(d.nextStepAt) : fromLocalInput(d.nextStepAt)!,
    officeSize: { advocates: count(d.advocates)!, juniors: count(d.juniors)!, clerks: count(d.clerks)! },
    objection: d.objection,
    consentAsked: yes(d.consentAsked),
    consentGiven: yes(d.consentAsked) && yes(d.consentGiven),
  };
  if (d.decisionMakerPresent) outcome.decisionMakerPresent = yes(d.decisionMakerPresent);
  if (d.courts.length) outcome.courts = d.courts;
  if (d.practiceArea.trim()) outcome.practiceArea = d.practiceArea.trim();
  if (d.draftingLanguage.trim()) outcome.draftingLanguage = d.draftingLanguage.trim();
  if (d.firstDocument.trim()) outcome.firstDocument = d.firstDocument.trim();
  if (d.currentTool) outcome.currentTool = d.currentTool;
  if (d.accountCreated) outcome.accountCreated = yes(d.accountCreated);
  if (d.paid) outcome.paid = yes(d.paid);
  if (d.trialRequested) outcome.trialRequested = yes(d.trialRequested);
  if (d.travelKm.trim()) outcome.travelKm = Number(d.travelKm);
  if (d.notes.trim()) outcome.notes = d.notes.trim();
  const body: SalesOutcomeInput = { outcome };
  if (d.stage) body.stage = d.stage;
  if (d.stage === 'LOST' || d.stage === 'DISQUALIFIED') body.lostReason = d.lostReason.trim();
  if (d.held === 'rescheduled') body.rescheduleTo = fromLocalInput(d.rescheduleTo);
  return body;
}
