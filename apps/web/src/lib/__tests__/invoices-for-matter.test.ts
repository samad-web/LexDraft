import { describe, expect, it } from 'vitest';
import type { Invoice } from '@lexdraft/types';
import { expensesForMatter, invoicesForMatter } from '../matter-match';

const inv = (id: string, client: string, caseId: string | null): Invoice => ({
  id, invoiceNo: id, client, amountInr: 1000, issuedDate: '2026-12-01', dueDate: '2026-12-31',
  status: 'pending', caseId,
});

describe("a case page's invoices", () => {
  const list = [
    inv('linked-here', 'Asha Traders', 'case-a'),
    inv('linked-other', 'Asha Traders', 'case-b'),
    inv('old-unlinked', ' asha traders ', null),
    inv('someone-else', 'Other Client', null),
  ];

  it('shows invoices linked to this case only, when the client has several cases', () => {
    const r = invoicesForMatter(list, { id: 'case-a', client: 'Asha Traders' }, 2);
    expect(r.mine.map((i) => i.id)).toEqual(['linked-here']);
    expect(r.unlinkedElsewhere).toBe(1);
  });

  it("also shows the client's unlinked invoices when this is the client's only case", () => {
    const r = invoicesForMatter(list, { id: 'case-a', client: 'Asha Traders' }, 1);
    expect(r.mine.map((i) => i.id)).toEqual(['linked-here', 'old-unlinked']);
    expect(r.unlinkedElsewhere).toBe(0);
  });

  it("never shows another case's invoice, or another client's", () => {
    const r = invoicesForMatter(list, { id: 'case-c', client: 'Other Client' }, 1);
    expect(r.mine.map((i) => i.id)).toEqual(['someone-else']);
  });
});

describe("a case page's expenses (code review item 4)", () => {
  it('counts only expenses linked to the case, never by matching the case name', () => {
    const list = [
      { id: 'linked-here', caseId: 'case-a', caseLabel: 'Rao v. State' },
      { id: 'linked-other', caseId: 'case-b', caseLabel: 'Rao v. State' },
      // Two cases are called "Rao v. State", so this one was left unlinked.
      { id: 'same-name-unlinked', caseId: null, caseLabel: 'Rao v. State' },
    ];
    expect(expensesForMatter(list, 'case-a').map((e) => e.id)).toEqual(['linked-here']);
    expect(expensesForMatter(list, 'case-b').map((e) => e.id)).toEqual(['linked-other']);
  });
});
