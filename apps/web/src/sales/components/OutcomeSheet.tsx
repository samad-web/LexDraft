import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SalesMe, SalesMeeting, SalesStage, SalesTemperature } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorText, salesTeamApi } from '../api';
import { fmtWhen, modeLabel, TEMP_LABEL } from '../format';
import {
  blankOutcome, CLOSING_STAGES, draftFrom, outcomeInput, validateOutcome, type Courts, type CurrentTool, type OutcomeDraft, type OutcomeErrors,
} from '../outcome';
import { refreshMeetings } from '../queries';
import { Choice, YesNo } from './bits';

const HELD: Array<{ key: OutcomeDraft['held'] & string; label: string }> = [
  { key: 'held', label: 'Held' }, { key: 'no_show', label: 'No-show' },
  { key: 'rescheduled', label: 'Rescheduled' }, { key: 'cancelled', label: 'Cancelled' },
];
const COURTS: Array<{ key: Courts; label: string }> = [
  { key: 'district', label: 'District court' }, { key: 'high_court', label: 'High Court' },
  { key: 'supreme_court', label: 'Supreme Court' }, { key: 'tribunal', label: 'Tribunal' },
];
const TOOLS: Array<{ key: CurrentTool; label: string }> = [
  { key: 'manual', label: 'By hand' }, { key: 'word', label: 'Word' }, { key: 'other_software', label: 'Other software' }, { key: 'none', label: 'Nothing' },
];

/** The after-meeting form. Required fields first; the rest under "More details". */
export function OutcomeForm({ meeting, me, draft, setDraft, errors }: {
  meeting: SalesMeeting; me: SalesMe | undefined; draft: OutcomeDraft; setDraft: (d: OutcomeDraft) => void; errors: OutcomeErrors;
}) {
  const up = <K extends keyof OutcomeDraft>(k: K, v: OutcomeDraft[K]) => setDraft({ ...draft, [k]: v });
  const closing = !!draft.stage && CLOSING_STAGES.includes(draft.stage);
  const modes = me?.labels.meetingModes ?? [{ key: meeting.mode, label: modeLabel(me, meeting.mode) }];
  const objections = [...(me?.labels.objections ?? []).filter((o) => o.key !== 'none'), { key: 'none', label: 'None' }];
  const stages = (me?.labels.stages ?? []).filter((s) => s.key !== 'NEW');
  const temps = (['HOT', 'WARM', 'COLD'] as SalesTemperature[]).map((t) => ({ key: t, label: TEMP_LABEL[t] }));

  return (
    <div className="sl-stack">
      <Choice name="held" legend="Did the meeting happen?" value={draft.held} options={HELD} onChange={(v) => up('held', v)} error={errors.held} />
      {draft.held === 'rescheduled' && (
        <div className="sl-field">
          <label htmlFor="oc-resched">New meeting time</label>
          <input id="oc-resched" className="input" type="datetime-local" value={draft.rescheduleTo} onChange={(e) => up('rescheduleTo', e.target.value)} aria-invalid={!!errors.rescheduleTo} />
          {errors.rescheduleTo && <div className="sl-field-error" role="alert">{errors.rescheduleTo}</div>}
        </div>
      )}
      <div className="sl-field">
        <label htmlFor="oc-mode">How you met</label>
        <select id="oc-mode" className="input" value={draft.mode} onChange={(e) => up('mode', e.target.value as OutcomeDraft['mode'])} aria-invalid={!!errors.mode}>
          {modes.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
        {errors.mode && <div className="sl-field-error" role="alert">{errors.mode}</div>}
      </div>
      <Choice name="interest" legend="Interest" value={draft.interest} options={temps} onChange={(v) => up('interest', v)} error={errors.interest} />
      <div className="sl-field">
        <label htmlFor="oc-stage">Move the deal to <span className="hint">(optional)</span></label>
        <select id="oc-stage" className="input" value={draft.stage} onChange={(e) => up('stage', e.target.value as SalesStage | '')}>
          <option value="">Keep the stage</option>
          {stages.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
      </div>
      {(draft.stage === 'LOST' || draft.stage === 'DISQUALIFIED') && (
        <div className="sl-field">
          <label htmlFor="oc-lost">Why was it lost?</label>
          <input id="oc-lost" className="input" value={draft.lostReason} onChange={(e) => up('lostReason', e.target.value)} aria-invalid={!!errors.lostReason} />
          {errors.lostReason && <div className="sl-field-error" role="alert">{errors.lostReason}</div>}
        </div>
      )}
      <div className="sl-field">
        <label htmlFor="oc-next">Next step</label>
        <input id="oc-next" className="input" placeholder="e.g. Send the price, call on Friday" value={draft.nextStep} onChange={(e) => up('nextStep', e.target.value)} aria-invalid={!!errors.nextStep} />
        {errors.nextStep && <div className="sl-field-error" role="alert">{errors.nextStep}</div>}
      </div>
      <div className="sl-field">
        <label htmlFor="oc-next-at">Date of the next step {closing && <span className="hint">(not needed when closing the deal)</span>}</label>
        <input id="oc-next-at" className="input" type="datetime-local" value={draft.nextStepAt} onChange={(e) => up('nextStepAt', e.target.value)} aria-invalid={!!errors.nextStepAt} />
        {errors.nextStepAt && <div className="sl-field-error" role="alert">{errors.nextStepAt}</div>}
      </div>
      <fieldset className="sl-field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sl-legend" style={{ marginBottom: 6 }}>Office size</legend>
        <div className="sl-three">
          {([['advocates', 'Advocates'], ['juniors', 'Juniors'], ['clerks', 'Clerks']] as const).map(([k, label]) => (
            <div className="sl-field" key={k}>
              <label htmlFor={`oc-${k}`} style={{ fontWeight: 400 }}>{label}</label>
              <input id={`oc-${k}`} className="input" type="number" inputMode="numeric" min={0} value={draft[k]} onChange={(e) => up(k, e.target.value)} aria-invalid={!!errors.officeSize} />
            </div>
          ))}
        </div>
        {errors.officeSize && <div className="sl-field-error" role="alert">{errors.officeSize}</div>}
      </fieldset>
      <div className="sl-field">
        <label htmlFor="oc-objection">Main objection</label>
        <select id="oc-objection" className="input" value={draft.objection} onChange={(e) => up('objection', e.target.value)} aria-invalid={!!errors.objection}>
          <option value="">Pick one</option>
          {objections.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
        {errors.objection && <div className="sl-field-error" role="alert">{errors.objection}</div>}
      </div>
      <YesNo name="consentAsked" legend="Did you ask if we may send WhatsApp tips and updates (set-up and practice tips, news on features and plans; at most 1 a day, 3 a week)?" value={draft.consentAsked}
        onChange={(v) => setDraft({ ...draft, consentAsked: v, consentGiven: v === 'no' ? '' : draft.consentGiven })} error={errors.consentAsked} />
      {draft.consentAsked === 'yes' && (
        <YesNo name="consentGiven" legend="Did they say yes?" value={draft.consentGiven} onChange={(v) => up('consentGiven', v)} error={errors.consentGiven} />
      )}

      <details className="sl-more">
        <summary>More details</summary>
        <div className="sl-stack" style={{ marginTop: 8 }}>
          <YesNo name="dm" legend="Was the decision maker there?" value={draft.decisionMakerPresent} onChange={(v) => up('decisionMakerPresent', v)} />
          <fieldset className="sl-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="sl-legend" style={{ marginBottom: 6 }}>Courts</legend>
            <div className="sl-choice">
              {COURTS.map((c) => (
                <label key={c.key}>
                  <input type="checkbox" checked={draft.courts.includes(c.key)}
                    onChange={(e) => up('courts', e.target.checked ? [...draft.courts, c.key] : draft.courts.filter((x) => x !== c.key))} />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="sl-field"><label htmlFor="oc-area">Practice area</label><input id="oc-area" className="input" value={draft.practiceArea} onChange={(e) => up('practiceArea', e.target.value)} /></div>
          <div className="sl-field"><label htmlFor="oc-lang">Drafting language</label><input id="oc-lang" className="input" value={draft.draftingLanguage} onChange={(e) => up('draftingLanguage', e.target.value)} /></div>
          <div className="sl-field"><label htmlFor="oc-doc">First document they want</label><input id="oc-doc" className="input" value={draft.firstDocument} onChange={(e) => up('firstDocument', e.target.value)} /></div>
          <Choice name="tool" legend="What they use now" value={draft.currentTool} options={TOOLS} onChange={(v) => up('currentTool', v)} />
          <YesNo name="acct" legend="Account created at the meeting?" value={draft.accountCreated} onChange={(v) => up('accountCreated', v)} />
          <YesNo name="paid" legend="Paid (Razorpay link)?" value={draft.paid} onChange={(v) => up('paid', v)} />
          <YesNo name="trial" legend="Asked for a 7-day firm trial?" value={draft.trialRequested} onChange={(v) => up('trialRequested', v)} />
          <div className="sl-field">
            <label htmlFor="oc-km">Travel (km)</label>
            <input id="oc-km" className="input" type="number" inputMode="decimal" min={0} value={draft.travelKm} onChange={(e) => up('travelKm', e.target.value)} aria-invalid={!!errors.travelKm} />
            {errors.travelKm && <div className="sl-field-error" role="alert">{errors.travelKm}</div>}
          </div>
          <div className="sl-field"><label htmlFor="oc-notes">Notes</label><textarea id="oc-notes" className="input" value={draft.notes} onChange={(e) => up('notes', e.target.value)} /></div>
        </div>
      </details>
    </div>
  );
}

/** The form in a sheet (bottom sheet on phones), sent to POST /meetings/:id/outcome. */
export function OutcomeSheet({ meeting, me, onClose }: { meeting: SalesMeeting; me: SalesMe | undefined; onClose: () => void }) {
  const [draft, setDraft] = useState<OutcomeDraft>(() => (meeting.outcome ? draftFrom(meeting) : blankOutcome(meeting)));
  const [tried, setTried] = useState(false);
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const save = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof outcomeInput>>) => salesTeamApi.saveOutcome(meeting.id, body),
    onSuccess: () => {
      refreshMeetings(qc, meeting.leadId);
      showToast({ type: 'sage', text: 'Meeting form saved' });
      onClose();
    },
  });
  const errors = tried ? validateOutcome(draft) : {};
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const body = outcomeInput(draft);
    if (body) save.mutate(body);
  };
  const count = Object.keys(errors).length;
  return (
    <Modal
      open
      onClose={onClose}
      eyebrow="After the meeting"
      title={`${meeting.leadName} · ${fmtWhen(meeting.startsAt)}`}
      description="Fill this in after every meeting. It takes a minute."
      width={560}
      onSubmit={submit}
      footer={
        <div className="sl-stack" style={{ marginTop: 16 }}>
          {count > 0 && <div className="sl-error" role="alert">{count === 1 ? 'One answer is missing.' : `${count} answers are missing.`} See the marked fields.</div>}
          {save.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(save.error, 'Could not save the form.')}</div>}
          <div className="sl-composer-row">
            <button type="button" className="btn" onClick={onClose}>Later</button>
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      }
    >
      <OutcomeForm meeting={meeting} me={me} draft={draft} setDraft={setDraft} errors={errors} />
    </Modal>
  );
}
