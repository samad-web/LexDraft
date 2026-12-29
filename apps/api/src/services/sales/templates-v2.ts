/**
 * Nurture v2 message templates (build-docs/features/whatsapp-nurture-v2.md).
 *
 * The 39-message plan approved by the owner on 2026-12-29, after eight
 * simulated reviews (six lead personas, a Meta/WhatsApp compliance review and
 * an engine review). One list feeds three things: the crm_message_templates
 * seed, the Wasi/Meta submission (submit-approval) and the v2 flows.
 *
 * Rules every template here follows (Meta + Wasi):
 *  - named variables only ({{name}}), never the first or last thing in the body;
 *  - links live in URL buttons, never in the body; static URLs (no suffix);
 *  - MARKETING: footer "Reply STOP to opt out" + quick reply "Stop promotions",
 *    and they are only sent to leads with a recorded WhatsApp consent;
 *  - UTILITY: only about the person's own demo, order or account, no promotion;
 *  - body <= 1024 chars, button text <= 25, at most 2 URL buttons.
 *
 * Videos: the plan's videos (V1-V15) are not recorded yet, so every template
 * is text-first and reads complete without one. When a video exists, a
 * VIDEO-header copy is submitted under `${wasiName}_video` (header_media_key).
 */
import type { SalesTemplateButton, SalesTemplateCategory } from '@lexdraft/types';

export interface V2Template {
  key: string;
  name: string;
  wasiName: string;
  category: SalesTemplateCategory;
  body: string;
  footer: string | null;
  buttons: SalesTemplateButton[];
  /** Sample value for every {{variable}} in the body: Meta needs one per variable. */
  samples: Record<string, string>;
  /** The plan's video for this message, once recorded (sales_media key). */
  videoKey: string | null;
  /** Message ids in the approved plan this template carries. */
  planIds: string[];
}

const SITE = 'https://difai.in';
const url = (path: string, campaign: string) =>
  `${SITE}${path}${path.includes('?') ? '&' : '?'}utm_source=whatsapp&utm_medium=nurture&utm_campaign=${campaign}`;

export const STOP_PROMOTIONS = 'Stop promotions';
const MKT_FOOTER = 'Reply STOP to opt out';
const UTIL_FOOTER = 'DifAi by Sirah Digital';
const stopBtn: SalesTemplateButton = { type: 'QUICK_REPLY', text: STOP_PROMOTIONS };
const link = (text: string, path: string, campaign: string): SalesTemplateButton => ({ type: 'URL', text, url: url(path, campaign) });
const qr = (text: string): SalesTemplateButton => ({ type: 'QUICK_REPLY', text });

const N = { name: 'Selvaraj' };

function mkt(t: Omit<V2Template, 'category' | 'footer' | 'wasiName'> & { wasiName?: string }): V2Template {
  return { ...t, wasiName: t.wasiName ?? `difai_${t.key}`, category: 'MARKETING', footer: MKT_FOOTER, buttons: [...t.buttons, stopBtn] };
}
function util(t: Omit<V2Template, 'category' | 'footer' | 'wasiName'> & { wasiName?: string }): V2Template {
  return { ...t, wasiName: t.wasiName ?? `difai_${t.key}`, category: 'UTILITY', footer: UTIL_FOOTER };
}

/** Day-5 / day-7 "what is holding you back" options, in button order. */
export const NOTPAID_REASONS = ['Not sure it fits', 'The price', 'No time to set up', 'Client data safety', 'Payment problem'] as const;
export const DEMO_DONE_REASONS = ['The price', 'Time to set it up', 'Covers my documents?', 'Client data safety', 'Something else'] as const;

export const V2_TEMPLATES: V2Template[] = [
  // ---- Day 0, by where they came from (#first) -------------------------------
  mkt({
    key: 'open_meta_v2', name: 'Day 0 · came from a Meta ad', planIds: ['first.1'], videoKey: 'v1', samples: N,
    body: 'Hi {{name}}, welcome to DifAi. You may have seen our video on Instagram or Facebook.\n\n'
      + 'Here is how it works: you give the facts in plain words, typed or spoken, DifAi prepares the draft in Indian court format, and you check it before you file.\n\n'
      + 'One step is left: choosing your plan, from Rs 699 + GST a month.\n\n'
      + 'Reply with the document you draft most and we will tell you plainly if DifAi covers it.',
    buttons: [link('Choose a plan', '/onboarding', 'open_meta')],
  }),
  mkt({
    key: 'open_s138_v2', name: 'Day 0 · came from the Section 138 guide', planIds: ['first.2'], videoKey: 'v9_s138', samples: N,
    body: 'Hi {{name}}, welcome to DifAi. You found us through our guide on Section 138 cheque bounce notices.\n\n'
      + 'DifAi drafts that notice from plain facts. Any detail you have not given stays as a marked blank for you to fill, so nothing is guessed.\n\n'
      + 'One step is left: choosing your plan, from Rs 699 + GST a month.\n\n'
      + 'Reply here with the document you need and we will tell you plainly if DifAi covers it.',
    buttons: [link('Choose a plan', '/onboarding', 'open_s138')],
  }),
  mkt({
    key: 'signup_day0_v2', name: 'Day 0 · direct, referral or other page', planIds: ['first.4', 'first.3'], videoKey: 'v1', samples: N,
    body: 'Hi {{name}}, welcome to DifAi. Your account is ready.\n\n'
      + 'A good first job for it: one notice or petition you must draft this week. Give DifAi the facts in plain words, typed or spoken, as you would brief a junior. It prepares the draft in Indian court format for you to check.\n\n'
      + 'One step is left: choosing your plan, from Rs 699 + GST a month.\n\n'
      + 'Questions? Reply here. We answer Monday to Saturday, 10 am to 7 pm.',
    buttons: [link('Choose a plan', '/onboarding', 'signup_day0')],
  }),

  // ---- Not paid yet (#notpaid): days 2, 4, 7, 10 ---------------------------
  mkt({
    key: 'notpaid_day2', name: 'Not paid · day 2 · "does it make things up?"', planIds: ['notpaid.1'], videoKey: 'v2', samples: N,
    body: 'Hi {{name}}, a fair worry about AI drafting: what if it makes something up?\n\n'
      + 'DifAi is built not to guess. Any fact you have not given stays as a marked blank in the draft, so you see exactly what is missing before you fill it.\n\n'
      + 'Sections and citations are drafted from the law, but check them as you would a junior\'s draft before you file.\n\n'
      + 'Reply with a document you draft often and we will tell you plainly if DifAi covers it.',
    buttons: [link('See plans', '/pricing', 'notpaid_day2')],
  }),
  mkt({
    key: 'notpaid_day4_solo', name: 'Not paid · day 4 · advocate · cause list', planIds: ['notpaid.2'], videoKey: 'v3', samples: N,
    body: 'Hi {{name}}, who checks the cause list for you every day?\n\n'
      + 'Add each case once, by its CNR or by case type, number and year. DifAi checks eCourts at 9 am and 7 pm, updates the next date, and sends you a brief at 7 every morning: today\'s hearings, tasks due and reminders.\n\n'
      + 'Drafting and the diary come in one plan: Rs 699 + GST a month, or Rs 7,689 + GST a year (11 months\' price).\n\n'
      + 'Not sure which plan fits? Reply with how many advocates and clerks are in your office.',
    buttons: [link('See plans', '/pricing', 'notpaid_day4_solo')],
  }),
  mkt({
    key: 'notpaid_day4_chambers', name: 'Not paid · day 4 · chambers', planIds: ['notpaid.3'], videoKey: 'v6', samples: { ...N, firm: 'Raman Chambers' },
    body: 'Hi {{name}}, a quick note for {{firm}}.\n\n'
      + 'Chambers covers 3 advocates for Rs 1,699 + GST a month; Firm covers 8 for Rs 3,699 + GST. A clerk can have a Munshi seat for Rs 149 + GST a month: diary, cause list and eCourts. Everyone works from the same cases, drafts and hearing dates.\n\n'
      + 'Reply with how many advocates and clerks you have and we will tell you which plan fits.',
    buttons: [link('See plans', '/pricing', 'notpaid_day4_chambers')],
  }),
  mkt({
    key: 'notpaid_day4_firm', name: 'Not paid · day 4 · firm', planIds: ['notpaid.4'], videoKey: 'v6', samples: { ...N, firm: 'Hegde and Associates' },
    body: 'Hi {{name}}, a quick note for {{firm}}.\n\n'
      + 'With DifAi everyone works from the same cases, drafts and hearing dates, and can see what is due and who is on it. Firm covers up to 8 advocates for Rs 3,699 + GST a month, plus up to 4 Munshi seats for clerks at Rs 149 + GST each. For more than 8 advocates we size seats and credits to your office.\n\n'
      + 'Reply with your number of advocates and clerks and we will tell you what fits.',
    buttons: [link('See plans', '/pricing', 'notpaid_day4_firm')],
  }),
  mkt({
    key: 'notpaid_day7', name: 'Not paid · day 7 · what is holding you back', planIds: ['notpaid.5'], videoKey: null, samples: N,
    body: 'Hi {{name}}, your DifAi set-up is still one step short, so one honest question: what is holding you back?\n\n'
      + 'Tap the closest answer and we will help with that one thing. If you are not sure it fits, tell us the next document you have to draft and we will tell you plainly whether DifAi can do it.',
    buttons: NOTPAID_REASONS.map(qr),
  }),
  mkt({
    key: 'notpaid_day10', name: 'Not paid · day 10 · last set-up message', planIds: ['notpaid.6'], videoKey: null, samples: N,
    body: 'Hi {{name}}, this is the last of our set-up messages. Your account stays saved and there is no rush.\n\n'
      + 'When the next urgent draft lands on your desk, start with DifAi: give the facts, check the draft, download it in Word.\n\n'
      + 'If DifAi is not right for you, a one-line reply telling us why would help us a lot. From here on we will only send an occasional practice tip, and you can stop those any time.',
    buttons: [link('Open DifAi', '/app', 'notpaid_day10')],
  }),

  // ---- Demo (#booked, #missed, #done) ----------------------------------------
  util({
    key: 'demo_today_v2', name: 'Demo · 2 hours before', planIds: ['booked.3'], videoKey: null, samples: { ...N, time: '4:00 pm' },
    body: 'Hi {{name}}, your DifAi demo call is today at {{time}}. We will call you on this WhatsApp number.\n\n'
      + 'Court running late? Tap Change time, no need to explain.',
    buttons: [qr('I\'ll be there'), qr('Change time')],
  }),
  util({
    key: 'demo_missed', name: 'Demo · missed, same day', planIds: ['missed.1'], videoKey: null, samples: N,
    body: 'Hi {{name}}, we called for your DifAi demo today but could not reach you. Practice days get busy, no problem.\n\n'
      + 'Pick another time with the button below, or just reply with a day and time that suits you. After court is fine.',
    buttons: [link('Pick a new time', '/signup?intent=demo', 'demo_missed')],
  }),
  mkt({
    key: 'demo_missed_short', name: 'Demo · missed, day 2 · the short version', planIds: ['missed.2'], videoKey: 'v1', samples: N,
    body: 'Hi {{name}}, here is the short version of the demo:\n\n'
      + '- Give the facts in plain words; DifAi drafts in Indian court format\n'
      + '- Anything missing stays as a marked blank for you to fill and check\n'
      + '- Add a case by CNR and the next date updates from eCourts every morning and evening\n\n'
      + 'Want the full walkthrough? Pick a new time with the button below.',
    buttons: [link('Pick a new time', '/signup?intent=demo', 'demo_missed_short')],
  }),
  util({
    key: 'demo_keep_open', name: 'Demo · missed, day 7 · keep the request open?', planIds: ['missed.3'], videoKey: null, samples: N,
    body: 'Hi {{name}}, we still have not managed to show you DifAi. Should we keep your demo request open?\n\n'
      + 'Tap Keep it open and we will call when you are free, or pick a time yourself with the button below. If now is not the time, no problem.',
    buttons: [qr('Keep it open'), qr('Close it'), link('Pick a time', '/signup?intent=demo', 'demo_keep_open')],
  }),
  // Strict utility versions (2026-12-29): Meta refused demo_missed and demo_keep_open with 131049, the
  // per-person PROMOTIONAL limit, while the payment and demo-day reminders went through in the same minute,
  // so Meta treats them as marketing (a sign-up link, no booking details, persuasive lines). These name
  // the person's own booking, have reply buttons only and no link or persuasion. The v2 Demo missed flow uses them.
  util({
    key: 'demo_missed_v3', name: 'Demo · missed, same day (booking details only)', planIds: ['missed.1'], videoKey: null,
    samples: { name: 'Selvaraj', date: 'Mon, 5 Jan', time: '11:00 am' },
    body: 'Hi {{name}}, your DifAi demo call booked for {{date}} at {{time}} did not take place, as we could not reach you on this number.\n\n'
      + 'To book a new time, tap Reschedule or reply with a day and time. To cancel the request, tap Cancel demo.',
    buttons: [qr('Reschedule'), qr('Cancel demo')],
  }),
  util({
    key: 'demo_keep_open_v3', name: 'Demo · missed, day 7 · request still open (booking details only)', planIds: ['missed.3'], videoKey: null,
    samples: { name: 'Selvaraj', date: 'Mon, 5 Jan' },
    body: 'Hi {{name}}, your DifAi demo request for the call on {{date}} is still open, as the call has not taken place yet.\n\n'
      + 'Tap Keep it open and we will call you to fix a new time, or tap Close it to close the request.',
    buttons: [qr('Keep it open'), qr('Close it')],
  }),
  mkt({
    key: 'demo_done_day0', name: 'Demo done · same evening', planIds: ['done.1'], videoKey: 'v4', samples: N,
    body: 'Hi {{name}}, thank you for your time on the call today.\n\n'
      + 'Here are the steps we went through, so you can try them on your own matter: pick the document, give the facts, fill the marked blanks, download in Word.\n\n'
      + 'Your client data stays in your account, and nobody at DifAi opens your drafts unless you ask us for support.\n\n'
      + 'Any question from the call, reply here.',
    buttons: [link('Choose a plan', '/onboarding', 'demo_done_day0')],
  }),
  mkt({
    key: 'demo_done_day2', name: 'Demo done · day 2 · the three plans', planIds: ['done.2'], videoKey: 'v8', samples: N,
    body: 'Hi {{name}}, the three DifAi plans in one message: Advocate for one person (Rs 699 + GST a month), Chambers for 3 advocates (Rs 1,699 + GST) and Firm for 8 (Rs 3,699 + GST). Yearly costs 11 months\' price. A clerk\'s Munshi seat is Rs 149 + GST a month.\n\n'
      + 'Every payment gets a GST tax invoice; add your firm\'s GSTIN in Settings before paying.\n\n'
      + 'Not sure which fits? Reply with how many advocates and clerks you have.',
    buttons: [link('Compare plans', '/pricing', 'demo_done_day2')],
  }),
  mkt({
    key: 'demo_done_day5', name: 'Demo done · day 5 · what is stopping you', planIds: ['done.3'], videoKey: null, samples: N,
    body: 'Hi {{name}}, one honest question after the demo: what is stopping you from starting DifAi?\n\n'
      + 'Tap the closest answer and we will answer that one thing.',
    buttons: DEMO_DONE_REASONS.map(qr),
  }),

  // ---- Chose a plan, did not pay (#plan) -------------------------------------
  util({
    key: 'payment_pending', name: 'Checkout started, not paid · 2 hours', planIds: ['plan.1'], videoKey: null,
    samples: { ...N, plan_name: 'Chambers', amount: '2,004.82' },
    body: 'Hi {{name}}, your payment for the DifAi {{plan_name}} plan (Rs {{amount}} including GST) did not complete.\n\n'
      + 'You can finish it with the button below. If UPI or your card did not go through, or someone else in your office should pay, reply here and we will help you finish it.',
    buttons: [link('Complete payment', '/onboarding', 'payment_pending')],
  }),

  // ---- Paid (#paid) -----------------------------------------------------------
  mkt({
    key: 'paid_day0_v2', name: 'Paid · day 0 · no draft yet', planIds: ['paid.1'], videoKey: 'v4', samples: N,
    body: 'Hi {{name}}, your DifAi plan is on. Let us get your first draft done today.\n\n'
      + '1. Open DifAi and choose the document you need\n'
      + '2. Type or speak the facts, as you would brief a junior\n'
      + '3. Fill any marked blanks, check every section and citation, then download it in Word\n\n'
      + 'Stuck? Reply here, Monday to Saturday, 10 am to 7 pm. Please do not send client names or case papers on WhatsApp.',
    buttons: [link('Open DifAi', '/app', 'paid_day0')],
  }),
  mkt({
    key: 'paid_first_draft', name: 'Paid · day 0 · first draft already done', planIds: ['paid.1'], videoKey: null, samples: N,
    body: 'Hi {{name}}, your DifAi plan is on and your first draft is done. Good start.\n\n'
      + 'Before you file it: fill any marked blanks, check every section and citation, then download it in Word.\n\n'
      + 'Anything look off in the draft? Reply here. Please do not send client names or case papers on WhatsApp.',
    buttons: [link('Open DifAi', '/app', 'paid_first_draft')],
  }),
  mkt({
    key: 'paid_day1_v2', name: 'Paid · day 1 · advocate · add 5 hearings', planIds: ['paid.2'], videoKey: 'v3', samples: N,
    body: 'Hi {{name}}, today\'s step takes a few minutes and saves you looking up hearing dates.\n\n'
      + 'Add your next 5 hearings to DifAi. Use the CNR (the 16-character number on the eCourts case status page and on order copies), or find the case by case type, number and year.\n\n'
      + 'DifAi then checks eCourts at 9 am and 7 pm, updates the next date and reminds you before each hearing. Start with the 5 cases coming up soonest.',
    buttons: [link('Add a case', '/app', 'paid_day1')],
  }),
  mkt({
    key: 'paid_day1_chambers_v2', name: 'Paid · day 1 · chambers · invite juniors', planIds: ['paid.3'], videoKey: 'v6', samples: { ...N, firm: 'Raman Chambers' },
    body: 'Hi {{name}}, DifAi helps most when the whole chamber is on it.\n\n'
      + 'Today\'s step: invite your juniors to {{firm}}. Chambers has 3 advocate seats, and a clerk can have a Munshi seat for Rs 149 + GST a month. Need more advocates? Reply here and we will help you move to Firm.\n\n'
      + 'Then add your next 5 hearings by CNR or case number. Everyone sees the same cases, drafts and dates.',
    buttons: [link('Invite your juniors', '/app', 'paid_day1_chambers')],
  }),
  mkt({
    key: 'paid_day1_firm_v2', name: 'Paid · day 1 · firm · invite the team', planIds: ['paid.4'], videoKey: 'v6', samples: { ...N, firm: 'Hegde and Associates' },
    body: 'Hi {{name}}, DifAi helps most when the whole team is on it.\n\n'
      + 'Today\'s step: invite your team to {{firm}}. Firm has 8 advocate seats and up to 4 Munshi seats for clerks. Need more? Reply here and we will size it to your office.\n\n'
      + 'Then add the next 5 hearings by CNR or case number. Everyone sees the same cases, drafts and dates, and DifAi checks eCourts every morning and evening.',
    buttons: [link('Invite your team', '/app', 'paid_day1_firm')],
  }),
  mkt({
    key: 'paid_day3_v2', name: 'Paid · day 3 · change a draft by asking', planIds: ['paid.5'], videoKey: 'v5', samples: { ...N, court_language: 'Tamil' },
    body: 'Hi {{name}}, the first draft is the start, not the end.\n\n'
      + 'Open any draft and tell DifAi what to change, the way you would tell a junior: "add a ground on delay", "make paragraph 4 shorter", "translate this into {{court_language}}".\n\n'
      + 'Try one change on your last draft. You stay in charge: read the result before you file.',
    buttons: [link('Open DifAi', '/app', 'paid_day3')],
  }),
  mkt({
    key: 'paid_no_draft', name: 'Paid · day 3 · no draft yet', planIds: ['paid.5'], videoKey: null, samples: N,
    body: 'Hi {{name}}, your DifAi plan has been on for 3 days and there is no draft yet. That is common in a busy week.\n\n'
      + 'The quickest start: pick a notice you know well, give five lines of facts, and see what DifAi drafts. It takes about five minutes.\n\n'
      + 'Not sure where to begin? Reply here and someone from the team will walk you through it, Monday to Saturday, 10 am to 7 pm.',
    buttons: [link('Open DifAi', '/app', 'paid_no_draft')],
  }),

  // ---- Law students (#student) ------------------------------------------------
  mkt({
    key: 'student_day0_v2', name: 'Student · day 0 · honest answer + waitlist', planIds: ['student.1'], videoKey: null, samples: { name: 'Ananya' },
    body: 'Hi {{name}}, welcome to DifAi.\n\n'
      + 'A straight answer first: DifAi is a paid tool for practising advocates, from Rs 699 + GST a month, and there is no student plan yet.\n\n'
      + 'If a student plan would help you, tap Tell me first and we will message you once when it opens.',
    buttons: [qr('Tell me first')],
  }),

  // ---- Long term (#long): practice tips -----------------------------------------
  mkt({
    key: 'tip_s138_dates', name: 'Long term · day 21 · Section 138 dates', planIds: ['long.1'], videoKey: null, samples: N,
    body: 'Hi {{name}}, a small habit for cheque bounce matters. Write four dates at the top of the file:\n\n'
      + '1. The day the bank\'s return memo reached your client\n'
      + '2. The last day to send the notice: 30 days from (1)\n'
      + '3. The day the notice was served on the drawer\n'
      + '4. The last day to file the complaint: one month after the 15 days from (3) run out\n\n'
      + 'Most delays in a Section 138 matter start with one of these four dates.',
    buttons: [],
  }),
  mkt({
    key: 'tip_cnr', name: 'Long term · day 49 · write the CNR down', planIds: ['long.3'], videoKey: null, samples: N,
    body: 'Hi {{name}}, a habit that saves a missed date.\n\n'
      + 'On the day the case is registered, write the CNR number in the file and in your diary together. The CNR stays the same for the life of the case, and it is the quickest way to find the case on eCourts later.\n\n'
      + 'In DifAi, the CNR is all it takes for the next dates to update by themselves.',
    buttons: [],
  }),
  mkt({
    key: 'tip_week_ahead', name: 'Long term · day 63 · Sunday week-ahead', planIds: ['long.4'], videoKey: 'v15', samples: N,
    body: 'Hi {{name}}, ten minutes on Sunday evening saves a rushed Monday.\n\n'
      + 'Check three things: which cases are listed this week, which tasks are due, and which reminders are coming up. DifAi sends the same three in a brief at 7 every morning.',
    buttons: [link('Open DifAi', '/app', 'tip_week_ahead')],
  }),
];

export const V2_KEYS = new Set(V2_TEMPLATES.map((t) => t.key));
export const v2Template = (key: string) => V2_TEMPLATES.find((t) => t.key === key) ?? null;
