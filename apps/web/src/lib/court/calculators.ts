// court-mode-calculators: limitation, s.138, court fee and stamp duty work
// offline (owner 2026-12-02). The web app runs the API's own pure calculator
// files, so there is one copy of the rules and the answers are identical; the
// API routes stay as they are for anything else that calls them.
import {
  calculate,
  computeDeadline,
  FILING_TYPES,
  getRules,
} from '../../../../api/src/services/limitations.calculator';
import { calculatorsService } from '../../../../api/src/services/calculators.service';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Same checks the API's request validation makes, same wording. */
function need(ok: boolean, message: string): void {
  if (!ok) throw new Error(message);
}

export const localCalc = {
  filingTypes: () => ({ items: FILING_TYPES }),
  calculate(input: { filingTypeId: string; triggerDate: string; noticeReceivedDate?: string }) {
    need(!!input.filingTypeId, 'filingTypeId is required');
    need(ISO.test(input.triggerDate ?? ''), 'triggerDate must be ISO YYYY-MM-DD');
    if (input.noticeReceivedDate) need(ISO.test(input.noticeReceivedDate), 'noticeReceivedDate must be ISO YYYY-MM-DD');
    return calculate(input);
  },
  rules: () => ({ items: getRules() }),
  computeDeadline(input: { matterType: string; computedFrom: string; noticeReceivedDate?: string }) {
    need(!!input.matterType, 'matterType is required');
    need(ISO.test(input.computedFrom ?? ''), 'computedFrom must be ISO YYYY-MM-DD');
    if (input.noticeReceivedDate) need(ISO.test(input.noticeReceivedDate), 'noticeReceivedDate must be ISO YYYY-MM-DD');
    return computeDeadline(input);
  },
  states: () => ({ items: calculatorsService.listStates() }),
  courtFee(state: string, value: number) {
    need(Number.isFinite(value) && value >= 0, 'value must be 0 or more');
    return calculatorsService.courtFee({ stateCode: state, matterValueInr: value });
  },
  stampDuty(state: string, instrument: string, value: number) {
    need(Number.isFinite(value) && value >= 0, 'value must be 0 or more');
    return calculatorsService.stampDuty({ stateCode: state, instrument, considerationInr: value });
  },
  vakalatnama: (input: Parameters<typeof calculatorsService.vakalatnama>[0]) => calculatorsService.vakalatnama(input),
};
