import type { SalesBoardColumn, SalesLeadCard, SalesMeta, SalesStage, SalesTemplate } from '@lexdraft/types';

// A /admin/sales/meta answer shaped like the API's. Labels here are test data:
// the screens must show whatever the API sends.
const STAGES: SalesStage[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN', 'WON', 'LOST', 'DISQUALIFIED'];
const LABEL: Record<SalesStage, string> = {
  NEW: 'Fresh', CONTACTED: 'Spoke to', QUALIFIED: 'Qualified', DEMO_BOOKED: 'Demo booked', DEMO_DONE: 'Demo done',
  PLAN_CHOSEN: 'Plan chosen', WON: 'Paid', LOST: 'Lost', DISQUALIFIED: 'Disqualified',
};

export const meta: SalesMeta = {
  stages: STAGES.map((key) => ({ key, label: LABEL[key], kind: key === 'WON' ? 'won' : key === 'LOST' ? 'lost' : key === 'DISQUALIFIED' ? 'hidden' : 'open' })),
  boardStages: STAGES.filter((s) => s !== 'DISQUALIFIED'),
  triggers: [
    { key: 'LEAD_CREATED', label: 'New lead created', kind: 'event' },
    { key: 'STAGE_CHANGED', label: 'Pipeline stage changes', kind: 'event' },
    { key: 'APPOINTMENT_REMINDER', label: 'Before a demo call', kind: 'schedule' },
    { key: 'NO_RESPONSE', label: 'No contact for a period', kind: 'schedule' },
  ],
  conditionFields: [
    { key: 'stage', label: 'Stage', options: STAGES },
    { key: 'temperature', label: 'Temperature', options: ['HOT', 'WARM', 'COLD'] },
    { key: 'source', label: 'Source', options: ['SIGNUP', 'DEMO', 'WHATSAPP'] },
    { key: 'value', label: 'Monthly value (Rs)', options: null },
  ],
  actionLabels: {
    SEND_MESSAGE: 'Send WhatsApp', CREATE_TASK: 'Make a task', NOTIFY_ASSIGNEE: 'Alert the assigned person',
    NOTIFY_MANAGERS: 'Alert all admins', SET_FOLLOW_UP: 'Set next follow-up', SET_TEMPERATURE: 'Set temperature', SET_STAGE: 'Move stage',
    SET_WHATSAPP_CONSENT: 'Record WhatsApp tips consent',
  },
  temperatures: ['HOT', 'WARM', 'COLD'],
  sources: ['SIGNUP', 'DEMO', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'MANUAL', 'OTHER'],
  accountTypes: ['advocate', 'chambers', 'firm', 'student'],
  templateVariables: [{ key: 'name', label: 'First name' }, { key: 'link', label: 'Link' }],
  team: [{ id: 'u1', name: 'Owner', email: 'owner@difai.test' }],
};

export const templates: SalesTemplate[] = [
  { id: 't1', key: 'welcome', name: 'Welcome', body: 'Hi {{name}}', wasiTemplate: 'difai_welcome', active: true, updatedAt: '2026-12-28T00:00:00Z' },
];

export const card = (id: string, stage: SalesStage, extra: Partial<SalesLeadCard> = {}): SalesLeadCard => ({
  id, code: `LD-${id}`, name: `Lead ${id}`, city: 'Chennai', stage, temperature: 'WARM', source: 'SIGNUP', accountType: 'advocate',
  value: 999, assignedToId: null, nextFollowUpAt: null, lastContactAt: null, channel: null, ...extra,
});

export const columns = (): SalesBoardColumn[] => meta.boardStages.map((stage) => {
  const leads = stage === 'NEW' ? [card('1', 'NEW', { temperature: 'HOT', value: 2499 }), card('2', 'NEW', { city: null, value: null })] : [];
  return { stage, leads, count: stage === 'NEW' ? 7 : 0, value: stage === 'NEW' ? 12500 : 0 };
});
