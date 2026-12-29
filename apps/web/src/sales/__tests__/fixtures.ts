import type {
  SalesAlert, SalesMe, SalesMeeting, SalesTeamLeadDetail, SalesThread, SalesToday, SalesViewerRole,
} from '@lexdraft/types';

// Answers shaped like the /api/sales contract (packages/types/src/sales-team.ts).

export const me = (role: SalesViewerRole = 'rep', over: Partial<SalesMe> = {}): SalesMe => ({
  id: 'u-rep', name: 'Priya', email: 'priya@difai.test', role, available: true,
  team: [
    { id: 'u-rep', name: 'Priya', role: 'rep', available: true },
    { id: 'u-rep2', name: 'Karthik', role: 'rep', available: false },
    { id: 'u-mgr', name: 'Meena', role: 'manager', available: true },
  ],
  settings: { roundRobin: false, acceptMinutes: 10, matchCityLanguage: true, morningEmail: true },
  labels: {
    stages: [
      { key: 'NEW', label: 'New' }, { key: 'CONTACTED', label: 'Contacted' }, { key: 'DEMO_BOOKED', label: 'Demo booked' },
      { key: 'DEMO_DONE', label: 'Demo done' }, { key: 'WON', label: 'Won' }, { key: 'LOST', label: 'Lost' },
    ],
    sources: [{ key: 'MANUAL', label: 'Added by hand' }],
    callOutcomes: [{ key: 'spoke', label: 'Spoke' }, { key: 'no_answer', label: 'No answer' }, { key: 'call_back', label: 'Call back' }],
    meetingModes: [
      { key: 'VISIT', label: 'Office visit' }, { key: 'VIDEO', label: 'Video call' }, { key: 'PHONE', label: 'Phone call' },
      { key: 'WHATSAPP', label: 'WhatsApp call' }, { key: 'EVENT', label: 'At an event' },
    ],
    objections: [{ key: 'price', label: 'Price' }, { key: 'language', label: 'Language' }],
    returnReasons: [{ key: 'too_far', label: 'Too far' }, { key: 'other', label: 'Other' }],
  },
  ...over,
});

export const meeting = (over: Partial<SalesMeeting> = {}): SalesMeeting => ({
  id: 'm1', leadId: 'l1', leadName: 'Advocate Ramesh', leadCity: 'Chennai', assignedToId: 'u-rep', assignedToName: 'Priya',
  demoRequestId: null, mode: 'VISIT', startsAt: '2026-12-30T05:30:00Z', durationMin: 30, address: '12 High Court Road, Chennai',
  mapUrl: 'https://maps.google.com/?q=12', joinUrl: null, status: 'SCHEDULED', outcome: null, outcomeAt: null,
  outcomeMissing: false, note: null, createdAt: '2026-12-29T05:00:00Z', leadLanguage: 'en',
  onWayAt: null, checkIn: null, checkOutAt: null, site: null, ...over,
});

export const today = (): SalesToday => ({
  items: [
    { kind: 'task', at: '2026-12-30T09:00:00Z', leadId: 'l2', leadName: 'Advocate Lakshmi', phoneMasked: '+91 98•••••211', title: 'Send the price list', overdue: false },
    { kind: 'meeting', at: '2026-12-30T05:30:00Z', leadId: 'l1', leadName: 'Advocate Ramesh', phoneMasked: '+91 98•••••210', title: 'Office visit', overdue: false, meeting: meeting() },
    { kind: 'follow_up', at: '2026-12-29T04:00:00Z', leadId: 'l3', leadName: 'Advocate Suresh', phoneMasked: '+91 97•••••300', title: 'Call back about the trial', overdue: true },
    { kind: 'accept', at: '2026-12-30T04:40:00Z', leadId: 'l4', leadName: 'Advocate Divya', phoneMasked: '+91 99•••••400', title: 'New deal: accept it', overdue: false },
  ],
  counts: { meetings: 1, tasks: 1, followUps: 1, replies: 0, accept: 1, overdue: 1 },
});

export const lead = (over: Partial<SalesTeamLeadDetail> = {}): SalesTeamLeadDetail => ({
  id: 'l1', code: 'LD-101', name: 'Advocate Ramesh', city: 'Chennai', stage: 'DEMO_BOOKED', temperature: 'HOT', source: 'DEMO',
  accountType: 'advocate', value: null, assignedToId: 'u-rep', nextFollowUpAt: null, lastContactAt: null, channel: null,
  phoneMasked: '+91 98•••••210', assignedToName: 'Priya', assignedAt: '2026-12-29T05:00:00Z', acceptedAt: '2026-12-29T05:03:00Z',
  acceptDueAt: null, lastInboundAt: '2026-12-29T06:00:00Z', nextMeeting: { id: 'm1', mode: 'VISIT', startsAt: '2026-12-30T05:30:00Z' },
  outcomeMissing: false, email: null, language: null, messageOptIn: true, tipsConsent: false, note: null, lostReason: null, createdAt: '2026-12-28T05:00:00Z',
  activities: [{ id: 'a1', type: 'CALL', title: 'Call: spoke', body: 'Wants a demo at the office', userName: 'Priya', createdAt: '2026-12-29T05:10:00Z' }],
  meetings: [meeting()], tasks: [], assignments: [], facts: { drafts: 0, cases: 0, signedUp: false, paid: false }, ...over,
});

export const thread = (): SalesThread => ({
  messages: [
    { id: 'w2', direction: 'OUT', body: 'Hello Ramesh, this is Priya from DifAi.', templateKey: null, status: 'DELIVERED', error: null, automated: false, createdAt: '2026-12-29T06:05:00Z' },
    { id: 'w1', direction: 'IN', body: 'Hi, I booked a demo.', templateKey: null, status: 'RECEIVED', error: null, automated: false, createdAt: '2026-12-29T06:00:00Z' },
  ],
  windowOpenUntil: null,
  sendMode: 'live',
});

export const assignedAlert = (over: Partial<SalesAlert> = {}): SalesAlert => ({
  id: 'n1', kind: 'assigned', title: 'New lead for you: Advocate Divya', body: 'Coimbatore · booked a demo', leadId: 'l4', meetingId: null,
  ackRequired: true, ackedAt: null, read: false, createdAt: '2026-12-30T04:30:00Z', ...over,
});
