import { describe, expect, it } from 'vitest';
import type { GroupExpense, GroupSettlement, ProjectGroup } from '../dto/projects';
import {
  allocate,
  balances,
  checkExpense,
  formatRupees,
  owedFor,
  ownerSummary,
  pairwiseDebts,
  paymentRequestText,
  suggestTransfers,
  summaryText,
  upiLink,
} from './split';

const ME = 'a0000000-0000-4000-8000-000000000001';
const RAVI = 'b0000000-0000-4000-8000-000000000002';
const MEERA = 'c0000000-0000-4000-8000-000000000003';
const KUMAR = 'd0000000-0000-4000-8000-000000000004';
const rs = (n: number) => n * 100;

const expense = (over: Partial<GroupExpense> = {}): GroupExpense => ({
  id: 'e0000000-0000-4000-8000-000000000001',
  date: '2027-03-10',
  title: 'Dinner',
  totalPaise: rs(900),
  payers: [{ participantId: ME, paidPaise: rs(900) }],
  splitMode: 'EQUAL',
  shares: [ME, RAVI, MEERA].map((participantId) => ({ participantId, weight: 1 })),
  ...over,
});

const group = (
  expenses: GroupExpense[] = [],
  settlements: GroupSettlement[] = [],
  ids: string[] = [ME, RAVI, MEERA],
): ProjectGroup => ({
  participants: ids.map((id, i) => ({
    id,
    name: ['Ashwin', 'Ravi', 'Meera', 'Kumar'][i]!,
    isOwner: i === 0,
  })),
  expenses,
  settlements,
});

const sum = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0);

describe('allocate', () => {
  it('splits in whole paise that add up exactly, giving the leftover to the largest remainders', () => {
    const three = allocate(
      10_000,
      [ME, RAVI, MEERA].map((id) => ({ id, weight: 1 })),
      'x',
    );
    expect([...three.values()].sort()).toEqual([3333, 3333, 3334]);
    expect(sum(three)).toBe(10_000);

    const four = allocate(
      100_001,
      [ME, RAVI, MEERA, KUMAR].map((id) => ({ id, weight: 1 })),
      'x',
    );
    expect([...four.values()].sort()).toEqual([25_000, 25_000, 25_000, 25_001]);

    // shares 2:3:5 of ₹100.01 and percentages 33.33 / 33.33 / 33.34 of ₹100.01
    const shares = allocate(
      10_001,
      [
        { id: ME, weight: 2 },
        { id: RAVI, weight: 3 },
        { id: MEERA, weight: 5 },
      ],
      'x',
    );
    expect([shares.get(ME), shares.get(RAVI), shares.get(MEERA)]).toEqual([2000, 3000, 5001]);
    const pct = allocate(
      10_001,
      [
        { id: ME, weight: 3333 },
        { id: RAVI, weight: 3333 },
        { id: MEERA, weight: 3334 },
      ],
      'x',
    );
    expect([pct.get(ME), pct.get(RAVI), pct.get(MEERA)]).toEqual([3333, 3333, 3335]);
  });

  it('gives the same answer every time, but not always the extra paisa to the same person', () => {
    const people = [ME, RAVI, MEERA].map((id) => ({ id, weight: 1 }));
    expect(allocate(10_000, people, 'same')).toEqual(
      allocate(10_000, [...people].reverse(), 'same'),
    );
    const lucky = new Set(
      Array.from({ length: 30 }, (_, i) => {
        const result = allocate(10_000, people, `expense-${i}`);
        return [...result].find(([, v]) => v === 3334)![0];
      }),
    );
    expect(lucky.size).toBeGreaterThan(1);
  });

  it('gives nothing to people with no weight, and everything-zero when nothing can be shared', () => {
    const result = allocate(
      1_000,
      [
        { id: ME, weight: 1 },
        { id: RAVI, weight: 0 },
      ],
      'x',
    );
    expect(result.get(ME)).toBe(1_000);
    expect(result.get(RAVI)).toBe(0);
    expect([...allocate(0, [{ id: ME, weight: 1 }], 'x').values()]).toEqual([0]);
    expect([...allocate(500, [{ id: ME, weight: 0 }], 'x').values()]).toEqual([0]);
  });

  it('always adds up exactly, whatever the amount and weights (500 seeded cases)', () => {
    let seed = 7;
    const next = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    for (let i = 0; i < 500; i++) {
      const total = 1 + Math.floor(next() * 5_000_000);
      const n = 1 + Math.floor(next() * 8);
      const weights = Array.from({ length: n }, (_, k) => ({
        id: `p${k}`,
        weight: 1 + Math.floor(next() * 9),
      }));
      const out = allocate(total, weights, `s${i}`);
      expect(sum(out)).toBe(total);
      const W = weights.reduce((s, w) => s + w.weight, 0);
      for (const w of weights) {
        expect(Math.abs(out.get(w.id)! - (total * w.weight) / W)).toBeLessThan(1);
      }
    }
  });
});

describe('owedFor', () => {
  it('splits equally, by shares, by percentage and by exact amounts', () => {
    expect(sum(owedFor(expense()).owed)).toBe(rs(900));
    expect(owedFor(expense()).owed.get(ME)).toBe(rs(300));

    const shares = owedFor(
      expense({
        splitMode: 'SHARES',
        shares: [
          { participantId: ME, weight: 2 },
          { participantId: RAVI, weight: 1 },
        ],
      }),
    );
    expect([shares.owed.get(ME), shares.owed.get(RAVI)]).toEqual([rs(600), rs(300)]);

    const pct = owedFor(
      expense({
        splitMode: 'PERCENT',
        shares: [
          { participantId: ME, weight: 7_000 },
          { participantId: RAVI, weight: 3_000 },
        ],
      }),
    );
    expect([pct.owed.get(ME), pct.owed.get(RAVI)]).toEqual([rs(630), rs(270)]);

    const exact = owedFor(
      expense({
        splitMode: 'EXACT',
        shares: [
          { participantId: ME, weight: rs(100) },
          { participantId: RAVI, weight: rs(800) },
        ],
      }),
    );
    expect([exact.owed.get(ME), exact.owed.get(RAVI)]).toEqual([rs(100), rs(800)]);
  });

  it('leaves out people with no weight, and says what is wrong when it does not add up', () => {
    const only = owedFor(
      expense({
        shares: [
          { participantId: ME, weight: 1 },
          { participantId: RAVI, weight: 0 },
        ],
      }),
    );
    expect([...only.owed.keys()]).toEqual([ME]);

    expect(owedFor(expense({ totalPaise: 0 })).problem).toBe('Enter an amount above zero.');
    expect(owedFor(expense({ shares: [] })).problem).toBe(
      'Choose at least one person to share the cost.',
    );
    expect(
      owedFor(
        expense({
          splitMode: 'PERCENT',
          shares: [
            { participantId: ME, weight: 6_000 },
            { participantId: RAVI, weight: 3_000 },
          ],
        }),
      ).problem,
    ).toBe('The percentages add up to 90%, not 100%.');
    expect(
      owedFor(expense({ splitMode: 'EXACT', shares: [{ participantId: ME, weight: rs(100) }] }))
        .problem,
    ).toBe('₹800 of the ₹900 is not assigned to anyone.');
    expect(
      owedFor(expense({ splitMode: 'EXACT', shares: [{ participantId: ME, weight: rs(1000) }] }))
        .problem,
    ).toBe('The amounts are ₹100 more than the ₹900 total.');
  });
});

describe('checkExpense', () => {
  const ids = new Set([ME, RAVI, MEERA]);
  it('accepts a good expense and explains each kind of mistake', () => {
    expect(checkExpense(expense(), ids)).toBeNull();
    expect(checkExpense(expense({ title: '  ' }), ids)).toBe('Give the expense a name.');
    expect(checkExpense(expense({ payers: [] }), ids)).toBe('Say who paid.');
    expect(
      checkExpense(
        expense({
          payers: [
            { participantId: ME, paidPaise: rs(400) },
            { participantId: RAVI, paidPaise: rs(400) },
          ],
        }),
        ids,
      ),
    ).toBe('The payers paid ₹800, but the expense is ₹900.');
    expect(
      checkExpense(
        expense({
          payers: [
            { participantId: ME, paidPaise: rs(900) },
            { participantId: RAVI, paidPaise: 0 },
          ],
        }),
        ids,
      ),
    ).toBe('Every payer must have paid something.');
    expect(
      checkExpense(expense({ payers: [{ participantId: KUMAR, paidPaise: rs(900) }] }), ids),
    ).toBe('Someone in this expense is not in the group.');
    expect(checkExpense(expense({ splitMode: 'PERCENT' }), ids)).toBe(
      'The percentages add up to 0.03%, not 100%.',
    );
  });

  it('accepts several payers who together paid the total', () => {
    expect(
      checkExpense(
        expense({
          payers: [
            { participantId: ME, paidPaise: rs(500) },
            { participantId: RAVI, paidPaise: rs(400) },
          ],
        }),
        ids,
      ),
    ).toBeNull();
  });
});

describe('balances', () => {
  it('adds up what each person paid and owes, and the nets cancel out', () => {
    const g = group([
      expense(), // Ashwin pays 900, split three ways
      expense({
        id: 'e0000000-0000-4000-8000-000000000002',
        title: 'Taxi',
        totalPaise: rs(300),
        payers: [{ participantId: RAVI, paidPaise: rs(300) }],
      }),
    ]);
    const rows = new Map(balances(g).map((r) => [r.participantId, r]));
    expect(rows.get(ME)).toMatchObject({
      paidPaise: rs(900),
      owedPaise: rs(400),
      netPaise: rs(500),
    });
    expect(rows.get(RAVI)).toMatchObject({
      paidPaise: rs(300),
      owedPaise: rs(400),
      netPaise: rs(-100),
    });
    expect(rows.get(MEERA)).toMatchObject({ paidPaise: 0, owedPaise: rs(400), netPaise: rs(-400) });
    expect([...rows.values()].reduce((s, r) => s + r.netPaise, 0)).toBe(0);
  });

  it('counts settlements, ignores voided ones, deleted expenses and expenses that do not add up', () => {
    const settlement: GroupSettlement = {
      id: 's0000000-0000-4000-8000-000000000001',
      date: '2027-03-12',
      fromId: MEERA,
      toId: ME,
      amountPaise: rs(100),
      method: 'UPI',
    };
    const g = group(
      [
        expense(),
        expense({
          id: 'e0000000-0000-4000-8000-000000000003',
          deletedAt: '2027-03-11T00:00:00Z',
          totalPaise: rs(5000),
          payers: [{ participantId: ME, paidPaise: rs(5000) }],
        }),
        expense({ id: 'e0000000-0000-4000-8000-000000000004', splitMode: 'PERCENT' }), // sums to nothing
      ],
      [
        settlement,
        {
          ...settlement,
          id: 's0000000-0000-4000-8000-000000000002',
          voidedAt: '2027-03-13T00:00:00Z',
          amountPaise: rs(9999),
        },
      ],
    );
    const rows = new Map(balances(g).map((r) => [r.participantId, r]));
    expect(rows.get(ME)).toMatchObject({ paidPaise: rs(900), netPaise: rs(600) - rs(100) });
    expect(rows.get(MEERA)).toMatchObject({ settledPaise: rs(100), netPaise: rs(-300) + rs(100) });
  });

  it('still counts someone who is in an expense but no longer in the group', () => {
    const g = group([expense({ payers: [{ participantId: KUMAR, paidPaise: rs(900) }] })]);
    expect(balances(g).find((r) => r.participantId === KUMAR)).toMatchObject({
      paidPaise: rs(900),
    });
  });
});

describe('suggestTransfers', () => {
  const nets = (entries: [string, number][]) => new Map(entries);
  const apply = (
    n: Map<string, number>,
    transfers: { from: string; to: string; amountPaise: number }[],
  ) => {
    const left = new Map(n);
    for (const t of transfers) {
      left.set(t.from, left.get(t.from)! + t.amountPaise);
      left.set(t.to, left.get(t.to)! - t.amountPaise);
    }
    return [...left.values()];
  };

  it('has the biggest debtor pay the biggest creditor, and everyone ends square', () => {
    const n = nets([
      [ME, rs(500)],
      [RAVI, rs(-100)],
      [MEERA, rs(-400)],
    ]);
    const plan = suggestTransfers(n);
    expect(plan).toEqual([
      { from: MEERA, to: ME, amountPaise: rs(400) },
      { from: RAVI, to: ME, amountPaise: rs(100) },
    ]);
    expect(apply(n, plan).every((v) => v === 0)).toBe(true);
  });

  it('finds fewer payments than the simple method when independent groups can settle separately', () => {
    // two friends square with each other, and three others settle among themselves
    const A = 'a1',
      B = 'b1',
      C = 'c1',
      D = 'd1',
      E = 'e1';
    const n = nets([
      [A, 5],
      [B, -5],
      [C, 4],
      [D, 3],
      [E, -7],
    ]);
    const plan = suggestTransfers(n);
    expect(plan).toHaveLength(3); // simple matching would need 4
    expect(apply(n, plan).every((v) => v === 0)).toBe(true);
    // nobody is asked to pay someone from the other group
    expect(plan.some((t) => (t.from === A && t.to !== B) || (t.to === A && t.from !== B))).toBe(
      false,
    );
  });

  it('is the same for the same balances however they are listed, and breaks ties by id', () => {
    const a = nets([
      ['b', 10],
      ['a', 10],
      ['c', -10],
      ['d', -10],
    ]);
    const b = nets([
      ['d', -10],
      ['c', -10],
      ['a', 10],
      ['b', 10],
    ]);
    expect(suggestTransfers(a)).toEqual(suggestTransfers(b));
    expect(suggestTransfers(a)).toHaveLength(2);
  });

  it('has nothing to do when all is square, and refuses balances that do not add up', () => {
    expect(
      suggestTransfers(
        nets([
          [ME, 0],
          [RAVI, 0],
        ]),
      ),
    ).toEqual([]);
    expect(
      suggestTransfers(
        nets([
          [ME, 10],
          [RAVI, -5],
        ]),
      ),
    ).toEqual([]);
  });

  it('settles a large group with the simple method, never with more payments than people', () => {
    const entries: [string, number][] = Array.from({ length: 18 }, (_, i) => [
      `p${String(i).padStart(2, '0')}`,
      i < 9 ? 100 + i : -(100 + (i - 9) + 0),
    ]);
    const total = entries.reduce((s, [, v]) => s + v, 0);
    entries[17] = [entries[17]![0], entries[17]![1] - total];
    const n = nets(entries);
    const plan = suggestTransfers(n);
    expect(plan.length).toBeLessThanOrEqual(17);
    expect(apply(n, plan).every((v) => v === 0)).toBe(true);
  });

  it('settles every random trip exactly, within one fewer payment than people (200 seeded cases)', () => {
    let seed = 11;
    const next = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    for (let i = 0; i < 200; i++) {
      const n = 2 + Math.floor(next() * 8);
      const values = Array.from({ length: n - 1 }, () => Math.floor(next() * 20_001) - 10_000);
      values.push(-values.reduce((s, v) => s + v, 0));
      const map = nets(values.map((v, k) => [`p${k}`, v]));
      const plan = suggestTransfers(map);
      expect(apply(map, plan).every((v) => v === 0)).toBe(true);
      expect(plan.length).toBeLessThanOrEqual(Math.max(0, n - 1));
      expect(plan.every((t) => t.amountPaise > 0)).toBe(true);
    }
  });
});

describe('pairwiseDebts', () => {
  it('shows who owes whom expense by expense, netting opposite debts and settlements', () => {
    const g = group(
      [
        expense(), // Ashwin paid 900 for three: Ravi and Meera each owe 300
        expense({
          id: 'e0000000-0000-4000-8000-000000000002',
          title: 'Taxi',
          totalPaise: rs(150),
          payers: [{ participantId: RAVI, paidPaise: rs(150) }],
        }), // Ashwin and Meera each owe Ravi 50, Ravi owes himself
      ],
      [
        {
          id: 's0000000-0000-4000-8000-000000000001',
          date: '2027-03-12',
          fromId: MEERA,
          toId: ME,
          amountPaise: rs(100),
          method: 'CASH',
        },
      ],
    );
    expect(pairwiseDebts(g)).toEqual(
      [
        { from: RAVI, to: ME, amountPaise: rs(250) }, // 300 owed by Ravi, less the 50 Ashwin owes back
        { from: MEERA, to: ME, amountPaise: rs(200) }, // 300 less the 100 already settled
        { from: MEERA, to: RAVI, amountPaise: rs(50) },
      ].sort((a, b) => b.amountPaise - a.amountPaise || a.from.localeCompare(b.from)),
    );
  });

  it('splits a person’s share among several payers in proportion to what each paid', () => {
    const g = group([
      expense({
        payers: [
          { participantId: ME, paidPaise: rs(600) },
          { participantId: RAVI, paidPaise: rs(300) },
        ],
        shares: [{ participantId: MEERA, weight: 1 }],
      }),
    ]);
    expect(pairwiseDebts(g)).toEqual([
      { from: MEERA, to: ME, amountPaise: rs(600) },
      { from: MEERA, to: RAVI, amountPaise: rs(300) },
    ]);
  });

  it('lists equal debts in a fixed order', () => {
    const g = group([
      expense({
        totalPaise: rs(600),
        payers: [{ participantId: ME, paidPaise: rs(600) }],
        shares: [
          { participantId: MEERA, weight: 1 },
          { participantId: RAVI, weight: 1 },
        ],
      }),
    ]);
    expect(pairwiseDebts(g).map((t) => t.from)).toEqual([RAVI, MEERA]);
  });

  it('skips expenses that do not add up and deleted ones', () => {
    const g = group([
      expense({ splitMode: 'PERCENT' }),
      expense({ id: 'e0000000-0000-4000-8000-000000000009', deletedAt: '2027-03-11T00:00:00Z' }),
    ]);
    expect(pairwiseDebts(g)).toEqual([]);
  });
});

describe('ownerSummary', () => {
  it('shows what the owner paid out, what it really cost them, and where they stand', () => {
    const g = group([expense()]);
    expect(ownerSummary(g)).toEqual({ paidPaise: rs(900), sharePaise: rs(300), netPaise: rs(600) });
  });

  it('is null when nobody in the group is marked as the owner', () => {
    const g = group([expense()]);
    g.participants[0]!.isOwner = false;
    expect(ownerSummary(g)).toBeNull();
  });
});

describe('formatting and messages', () => {
  it('formats rupees with Indian grouping, paise only when present, and negatives', () => {
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(99_900)).toBe('₹999');
    expect(formatRupees(123_456_700)).toBe('₹12,34,567');
    expect(formatRupees(10_050)).toBe('₹100.50');
    expect(formatRupees(5)).toBe('₹0.05');
    expect(formatRupees(-250_000)).toBe('-₹2,500');
  });

  it('writes a payment request, with or without a UPI id', () => {
    expect(paymentRequestText('Ravi', rs(1250), 'Goa trip', 'ravi@okbank')).toBe(
      'Hi Ravi, for Goa trip please pay ₹1,250 to ravi@okbank. Thanks!',
    );
    expect(paymentRequestText('Ravi', rs(1250), 'Goa trip')).toBe(
      'Hi Ravi, for Goa trip please pay ₹1,250. Thanks!',
    );
    expect(paymentRequestText('Ravi', rs(1250), 'Goa trip', null)).toContain('₹1,250.');
  });

  it('builds a UPI link with only the standard fields, encoded', () => {
    const link = upiLink('ravi@okbank', 'Ravi K', 125_050, 'Goa trip & more');
    expect(link).toBe(
      'upi://pay?pa=ravi%40okbank&pn=Ravi%20K&am=1250.50&cu=INR&tn=Goa%20trip%20%26%20more',
    );
    expect(link).not.toContain('tr=');
    expect(link).not.toContain('mc=');
  });

  it('summarises the trip as text, including a settled-up trip and an unknown person', () => {
    const g = group([expense()]);
    const text = summaryText(g, 'Goa trip');
    const lines = text.split('\n');
    expect(lines.slice(0, 6)).toEqual([
      'Goa trip: who owes whom',
      'Total spent together: ₹900',
      'Ashwin: paid ₹900, share ₹300',
      'Ravi: paid ₹0, share ₹300',
      'Meera: paid ₹0, share ₹300',
      'To settle up:',
    ]);
    expect(lines.slice(6).sort()).toEqual(['Meera pays Ashwin ₹300', 'Ravi pays Ashwin ₹300']);

    const squared = group([expense({ shares: [{ participantId: ME, weight: 1 }] })]);
    expect(summaryText(squared, 'Solo').split('\n').at(-1)).toBe('Everyone is settled up.');

    const stranger = group([expense({ payers: [{ participantId: KUMAR, paidPaise: rs(900) }] })]);
    expect(summaryText(stranger, 'Odd')).toContain('pays Someone');
  });
});
