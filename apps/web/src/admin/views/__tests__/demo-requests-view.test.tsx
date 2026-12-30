/** Admin UX review: demo requests show when the call is booked (IST), the
 *  booking hours sit below the list in a closed panel, and the status picker
 *  is wide enough for "Missed the call". */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { DemoRequestRow } from '../DemoRequestsView';

const state = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({ invalidateQueries: () => undefined, setQueryData: () => undefined }),
  useQuery: () => ({ data: { items: state.items }, isLoading: false, isError: false }),
  useMutation: () => ({ mutate: () => undefined, isPending: false }),
}));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('../DemoCalendarPanel', () => ({ DemoCalendarPanel: () => <div>HOURS-EDITOR</div> }));

import { bookedFor, demoInternalNote, DemoRequestsView, visibleDemos } from '../DemoRequestsView';

const row = (p: Partial<DemoRequestRow>): DemoRequestRow => ({
  id: 'd1', submittedAt: '2026-12-28T16:58:00Z', name: 'Farhan Qureshi', email: 'f@example.in', firmName: null, phone: null,
  preferredTime: null, message: null, demoType: 'schedule', status: 'missed', ...p,
});

describe('Demo requests', () => {
  it('"Call booked for" is the booked time in IST, else the time they asked for', () => {
    expect(bookedFor({ scheduledAt: '2026-12-30T14:58:00Z', preferredTime: 'Evening' })).toEqual({ main: '30 Dec 2026, 8:28 pm', sub: null });
    expect(bookedFor({ scheduledAt: null, preferredTime: 'Evening' })).toEqual({ main: 'Not booked', sub: 'Asked for: Evening' });
    expect(bookedFor({ scheduledAt: null, preferredTime: null }).main).toBe('Not booked');
  });

  it('has the column, puts the hours editor after the list in a closed panel', () => {
    state.items = [row({ scheduledAt: '2026-12-30T14:58:00Z' })];
    const html = renderToStaticMarkup(<MemoryRouter><DemoRequestsView /></MemoryRouter>);
    expect(html).toContain('Call booked for');
    expect(html).toContain('30 Dec 2026, 8:28 pm');
    expect(html.indexOf('Call booked for')).toBeLessThan(html.indexOf('HOURS-EDITOR'));
    expect(html).toMatch(/<details class="card acc-collapsible">/);
    expect(html).toContain('Booking hours');
    expect(html).toContain('acc-demo-status');
    expect(html).toContain('Missed the call');
  });
});

describe('internal / test bookings (fix round 2)', () => {
  it('hidden by default, counted, shown on request', () => {
    const rows = [row({ id: 'a' }), row({ id: 'b', internal: true, internalReason: 'company_email' })];
    expect(visibleDemos(rows, false)).toEqual({ rows: [rows[0]], hidden: 1 });
    expect(visibleDemos(rows, true)).toEqual({ rows, hidden: 0 });
  });

  it('by-rule note only when the rule (not a person) left it out', () => {
    expect(demoInternalNote({ internal: true, internalMarked: false, internalReason: 'company_email' })).toContain('Already left out automatically: a company email');
    expect(demoInternalNote({ internal: true, internalMarked: true, internalReason: 'marked' })).toBeNull();
    expect(demoInternalNote({ internal: false, internalMarked: false, internalReason: null })).toBeNull();
  });

  it('the page leaves internal bookings out and offers to show them', () => {
    state.items = [row({ id: 'a', name: 'Real Person' }), row({ id: 'b', name: 'Test Booker', internal: true, internalReason: 'test_list' })];
    const html = renderToStaticMarkup(<MemoryRouter><DemoRequestsView /></MemoryRouter>);
    expect(html).toContain('Real Person');
    expect(html).not.toContain('Test Booker');
    expect(html).toContain('1 hidden');
  });
});
