/** Send windows, marketing caps and working hours for WhatsApp nurture v2 (all IST). */
import { describe, expect, it } from 'vitest';
import { inWindow, istDate, nextAllowed, parseSkipDates } from '../sales/send-window';
import { capFreeAt } from '../sales/caps';
import { addWorkingMinutes, formatReplyBy, replyBy } from '../sales/working-hours';

const IST = 5.5 * 3_600_000;
/** 2027-01-04 is a Monday. ist('2027-01-04', 19, 30) = 19:30 IST that day. */
const ist = (date: string, h: number, m = 0) => new Date(Date.parse(`${date}T00:00:00Z`) - IST + (h * 60 + m) * 60_000);
const H = 3_600_000;

describe('send windows', () => {
  it('instant: 07:30-21:00 every day (no marketing late at night), the end is exclusive', () => {
    expect(nextAllowed('instant', ist('2027-01-03', 12))).toEqual(ist('2027-01-03', 12)); // a Sunday is fine
    expect(nextAllowed('instant', ist('2027-01-04', 6))).toEqual(ist('2027-01-04', 7, 30));
    expect(nextAllowed('instant', ist('2027-01-04', 21))).toEqual(ist('2027-01-05', 7, 30));
    expect(nextAllowed('instant', ist('2027-01-04', 23))).toEqual(ist('2027-01-05', 7, 30));
    expect(nextAllowed('instant', ist('2027-01-04', 20, 59))).toEqual(ist('2027-01-04', 20, 59));
    // A Sunday 22:00 (an admin marking a demo done late) waits for Monday morning.
    expect(nextAllowed('instant', ist('2027-01-03', 22))).toEqual(ist('2027-01-04', 7, 30));
    expect(inWindow('instant', ist('2027-01-04', 7, 30))).toBe(true);
  });

  it('evening: 19:00-20:45 Monday to Saturday, never Sunday', () => {
    expect(nextAllowed('evening', ist('2027-01-04', 11))).toEqual(ist('2027-01-04', 19));
    expect(nextAllowed('evening', ist('2027-01-04', 20, 44))).toEqual(ist('2027-01-04', 20, 44));
    expect(nextAllowed('evening', ist('2027-01-04', 20, 45))).toEqual(ist('2027-01-05', 19));
    // Saturday after the window -> Monday (Sunday skipped).
    expect(nextAllowed('evening', ist('2027-01-09', 21))).toEqual(ist('2027-01-11', 19));
    expect(nextAllowed('evening', ist('2027-01-10', 19, 30))).toEqual(ist('2027-01-11', 19));
  });

  it('evening skips the skip dates; the other windows ignore them', () => {
    const skip = ['2027-01-14', '2027-01-15'];
    expect(nextAllowed('evening', ist('2027-01-14', 10), skip)).toEqual(ist('2027-01-16', 19));
    expect(nextAllowed('utility', ist('2027-01-14', 10), skip)).toEqual(ist('2027-01-14', 10));
    expect(nextAllowed('instant', ist('2027-01-14', 5), skip)).toEqual(ist('2027-01-14', 7, 30));
  });

  it('utility: 09:00-21:00 every day', () => {
    expect(nextAllowed('utility', ist('2027-01-03', 8))).toEqual(ist('2027-01-03', 9));
    expect(nextAllowed('utility', ist('2027-01-03', 21))).toEqual(ist('2027-01-04', 9));
    // Just after midnight IST (still the previous day in UTC).
    expect(nextAllowed('utility', ist('2027-01-04', 0, 10))).toEqual(ist('2027-01-04', 9));
  });

  it('reads skip dates tolerantly', () => {
    expect(parseSkipDates(['2027-01-14', 'nope', 5, '2027-1-1'])).toEqual(['2027-01-14']);
    expect(parseSkipDates({ dates: ['2027-01-26'] })).toEqual(['2027-01-26']);
    expect(parseSkipDates(null)).toEqual([]);
    expect(istDate(ist('2027-01-04', 0, 5))).toBe('2027-01-04');
  });
});

describe('marketing caps', () => {
  const now = ist('2027-01-06', 19, 30);
  it('no earlier marketing: send now', () => {
    expect(capFreeAt([], now)).toBeNull();
    expect(capFreeAt([new Date(now.getTime() - 50 * H)], now)).toBeNull();
  });
  it('one per IST day and 40 hours apart', () => {
    // Sent this morning: tomorrow is a new day, but 40 h from the morning is later.
    expect(capFreeAt([ist('2027-01-06', 9)], now)).toEqual(new Date(ist('2027-01-06', 9).getTime() + 40 * H));
    // Sent 30 h ago (yesterday 13:30): free 10 h from now.
    expect(capFreeAt([new Date(now.getTime() - 30 * H)], now)).toEqual(new Date(now.getTime() + 10 * H));
  });
  it('three in a rolling week: wait until the oldest of the three is a week old', () => {
    const sent = [ist('2027-01-01', 19), ist('2027-01-03', 19), ist('2027-01-05', 2)];
    expect(capFreeAt(sent, now)).toEqual(ist('2027-01-08', 19));
  });
  it('ignores sends after now', () => {
    expect(capFreeAt([new Date(now.getTime() + H)], now)).toBeNull();
  });
});

describe('working hours', () => {
  it('adds two working hours, Monday to Saturday 10:00-19:00', () => {
    expect(addWorkingMinutes(ist('2027-01-04', 14, 30), 120)).toEqual(ist('2027-01-04', 16, 30));
    expect(addWorkingMinutes(ist('2027-01-04', 18), 120)).toEqual(ist('2027-01-05', 11));
    expect(addWorkingMinutes(ist('2027-01-04', 7), 120)).toEqual(ist('2027-01-04', 12));
    // Saturday evening -> Monday 12:00; Sunday -> Monday.
    expect(addWorkingMinutes(ist('2027-01-09', 20), 120)).toEqual(ist('2027-01-11', 12));
    expect(addWorkingMinutes(ist('2027-01-10', 11), 120)).toEqual(ist('2027-01-11', 12));
  });
  it('says when, the way a person would', () => {
    expect(replyBy(ist('2027-01-04', 14, 30))).toBe('today 4:30 pm');
    expect(replyBy(ist('2027-01-04', 18))).toBe('tomorrow 11:00 am');
    expect(replyBy(ist('2027-01-09', 20))).toBe('Monday 12:00 pm');
    expect(formatReplyBy(ist('2027-01-04', 9), ist('2027-01-04', 1))).toBe('today 9:00 am');
  });
});
