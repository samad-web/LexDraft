/** WhatsApp nurture rules (build-docs/features/whatsapp-nurture.md). */
import { describe, expect, it } from 'vitest';
import {
  dueDay, firstName, inSendHours, istDayStart, pickMessage, plannedDays, profileOf, renderBody, roundFinished,
  segmentOf, trackOf, unknownPlaceholders, waLink, type MessageRow,
} from '../nurture';

const DAY = 86_400_000;
const start = new Date('2026-12-10T05:00:00Z'); // 10:30 IST
const at = (days: number, hours = 0) => new Date(start.getTime() + days * DAY + hours * 3_600_000);

const msg = (track: MessageRow['track'], segment: MessageRow['segment'], day: number, active = true): MessageRow => ({
  id: `${track}-${segment}-${day}`, track, segment, day, body: `${track} ${segment} ${day}`, wasi_template: null, active,
});
const MESSAGES = [
  msg('unpaid', 'all', 0), msg('unpaid', 'all', 1), msg('unpaid', 'all', 3), msg('unpaid', 'all', 7),
  msg('unpaid', 'chambers', 0), msg('unpaid', 'firm', 5), msg('unpaid', 'all', 4, false),
  msg('paid', 'all', 0), msg('student', 'all', 2),
];

describe('who gets which track', () => {
  it('maps the onboarding answers to a profile', () => {
    expect(profileOf('advocate', 'advocate')).toBe('solo');
    expect(profileOf('firm', 'chambers')).toBe('chambers');
    expect(profileOf('firm', 'law_firm')).toBe('firm');
    expect(profileOf('student', 'advocate')).toBe('student');
    expect(profileOf(null, null)).toBe('unknown');
  });
  it('students stay on the student track, paid or not; others switch when they pay', () => {
    expect(trackOf('student', true)).toBe('student');
    expect(trackOf('student', false)).toBe('student');
    expect(trackOf('solo', false)).toBe('unpaid');
    expect(trackOf('chambers', true)).toBe('paid');
    expect(trackOf('unknown', false)).toBe('unpaid');
  });
  it('unknown and student use the "all" wording', () => {
    expect(segmentOf('unknown')).toBe('all');
    expect(segmentOf('student')).toBe('all');
    expect(segmentOf('firm')).toBe('firm');
  });
});

describe('message choice', () => {
  it('a segment message replaces the "all" one for that day only', () => {
    expect(pickMessage(MESSAGES, 'unpaid', 'chambers', 0)?.id).toBe('unpaid-chambers-0');
    expect(pickMessage(MESSAGES, 'unpaid', 'chambers', 1)?.id).toBe('unpaid-all-1');
    expect(pickMessage(MESSAGES, 'unpaid', 'solo', 0)?.id).toBe('unpaid-all-0');
  });
  it('a turned-off message is not sent', () => {
    expect(pickMessage(MESSAGES, 'unpaid', 'all', 4)).toBeNull();
    expect(plannedDays(MESSAGES, 'unpaid', 'all')).toEqual([0, 1, 3, 7]);
  });
  it('a segment-only day is planned only for that segment', () => {
    expect(plannedDays(MESSAGES, 'unpaid', 'firm')).toEqual([0, 1, 3, 5, 7]);
    expect(plannedDays(MESSAGES, 'unpaid', 'solo')).toEqual([0, 1, 3, 7]);
  });
});

describe('due step', () => {
  const planned = [0, 1, 3, 7];
  it('day 0 is due at once', () => {
    expect(dueDay(start, at(0, 0.1), planned, [])).toBe(0);
  });
  it('nothing is due once day 0 is sent and day 1 has not come', () => {
    expect(dueDay(start, at(0, 20), planned, [0])).toBeNull();
    expect(dueDay(start, at(1), planned, [0])).toBe(1);
  });
  it('a late start or missed run sends only the latest step, never a burst', () => {
    expect(dueDay(start, at(3, 2), planned, [])).toBe(3);
    // day 1 was never sent; once day 3 is done, day 1 does not come back
    expect(dueDay(start, at(4), planned, [3])).toBeNull();
  });
  it('the round finishes after its last step, or after 10 days regardless', () => {
    expect(roundFinished(start, at(7, 1), planned, [0, 1, 3])).toBe(false);
    expect(roundFinished(start, at(7, 1), planned, [0, 1, 3, 7])).toBe(true);
    expect(roundFinished(start, at(10), planned, [0])).toBe(true);
    expect(roundFinished(start, at(2), [], [])).toBe(false);
  });
});

describe('text', () => {
  it('fills the placeholders and uses the first name only', () => {
    expect(firstName('Adv. Priya Raman')).toBe('Priya');
    expect(firstName('  ')).toBe('there');
    expect(renderBody('Hi {name}, {firm}: {link} {name}', { name: 'Priya', firm: 'Raman & Co', link: 'https://x/y' }))
      .toBe('Hi Priya, Raman & Co: https://x/y Priya');
  });
  it('catches unknown placeholders before saving', () => {
    expect(unknownPlaceholders('Hi {name} {Name} {plan} {link}')).toEqual(['Name', 'plan']);
    expect(unknownPlaceholders('Hi {name}')).toEqual([]);
  });
  it('builds a wa.me link with the text encoded', () => {
    expect(waLink('+91 98765 43210', 'Hi & bye?')).toBe('https://wa.me/919876543210?text=Hi%20%26%20bye%3F');
  });
});

describe('IST clock', () => {
  it('auto-sends only 10:00-19:00 IST', () => {
    expect(inSendHours(new Date('2026-12-10T04:29:00Z'))).toBe(false); // 09:59
    expect(inSendHours(new Date('2026-12-10T04:30:00Z'))).toBe(true);  // 10:00
    expect(inSendHours(new Date('2026-12-10T13:29:00Z'))).toBe(true);  // 18:59
    expect(inSendHours(new Date('2026-12-10T13:30:00Z'))).toBe(false); // 19:00
  });
  it('IST day starts at 18:30 UTC the day before', () => {
    expect(istDayStart(new Date('2026-12-10T20:00:00Z')).toISOString()).toBe('2026-12-10T18:30:00.000Z');
    expect(istDayStart(new Date('2026-12-10T10:00:00Z')).toISOString()).toBe('2026-12-09T18:30:00.000Z');
  });
});
