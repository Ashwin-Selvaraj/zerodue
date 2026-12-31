import type { ProjectGroup, TransactionDto } from '@zerodue/shared';
import { describe, expect, it } from 'vitest';
import {
  addParticipant,
  addSettlement,
  deleteExpense,
  emptyGroup,
  expenseFromTransaction,
  isInUse,
  linkedTransactionIds,
  ownerOf,
  removeParticipant,
  saveExpense,
  updateParticipant,
  voidSettlement,
} from './group';

const NOW = new Date('2027-03-12T10:00:00Z');
const problem = (r: unknown): string | null =>
  r && typeof r === 'object' && 'problem' in r ? (r as { problem: string }).problem : null;
const asGroup = (r: ProjectGroup | { problem: string }): ProjectGroup => {
  if ('problem' in r) throw new Error(r.problem);
  return r;
};

describe('people', () => {
  it('start with the owner, and add, rename and give a UPI id to others', () => {
    let g = emptyGroup('Ashwin');
    expect(g.participants).toHaveLength(1);
    expect(ownerOf(g)).toMatchObject({ name: 'Ashwin', isOwner: true });
    expect(emptyGroup('  ').participants[0]!.name).toBe('Me');

    g = asGroup(addParticipant(g, '  Ravi ', ' ravi@okbank '));
    const ravi = g.participants[1]!;
    expect(ravi).toMatchObject({ name: 'Ravi', vpa: 'ravi@okbank' });
    g = asGroup(addParticipant(g, 'Meera'));
    expect(g.participants[2]).not.toHaveProperty('vpa');

    g = asGroup(updateParticipant(g, ravi.id, { name: 'Ravi K', vpa: null }));
    expect(g.participants[1]).toMatchObject({ name: 'Ravi K', vpa: null });
    g = asGroup(updateParticipant(g, ravi.id, { vpa: ' r@upi ' }));
    expect(g.participants[1]!.vpa).toBe('r@upi');
    g = asGroup(updateParticipant(g, ravi.id, {}));
    expect(g.participants[1]!.name).toBe('Ravi K');
  });

  it('refuse empty or repeated names and more than thirty people', () => {
    const g = asGroup(addParticipant(emptyGroup('Ashwin'), 'Ravi'));
    expect(problem(addParticipant(g, ' '))).toBe('Enter their name.');
    expect(problem(addParticipant(g, 'ravi'))).toBe('There is already someone called ravi.');
    expect(problem(updateParticipant(g, g.participants[1]!.id, { name: '  ' }))).toBe(
      'A name cannot be empty.',
    );
    expect(problem(updateParticipant(g, g.participants[1]!.id, { name: 'ASHWIN' }))).toBe(
      'There is already someone called ASHWIN.',
    );
    // renaming someone to their own name is fine
    expect(problem(updateParticipant(g, g.participants[1]!.id, { name: 'ravi' }))).toBeNull();
    let many = emptyGroup('Me');
    for (let i = 0; i < 29; i++) many = asGroup(addParticipant(many, `P${i}`));
    expect(problem(addParticipant(many, 'One too many'))).toBe('A trip can have up to 30 people.');
  });

  it('can only be removed when nothing refers to them, and never the owner', () => {
    let g = asGroup(addParticipant(emptyGroup('Ashwin'), 'Ravi'));
    const [owner, ravi] = g.participants.map((p) => ({ id: p.id })) as [
      { id: string },
      { id: string },
    ];
    expect(problem(removeParticipant(g, owner.id))).toBe(
      'You cannot remove yourself from your own trip.',
    );
    expect(removeParticipant(g, 'nobody')).toBe(g);

    g = saveExpense(g, {
      id: 'e1',
      date: '2027-03-10',
      title: 'Dinner',
      totalPaise: 1000,
      payers: [{ participantId: owner.id, paidPaise: 1000 }],
      splitMode: 'EQUAL',
      shares: [owner.id, ravi.id].map((participantId) => ({ participantId, weight: 1 })),
    });
    expect(isInUse(g, ravi.id)).toBe(true);
    expect(problem(removeParticipant(g, ravi.id))).toBe(
      'Ravi is in expenses or payments. Delete those first.',
    );

    g = deleteExpense(g, 'e1', NOW);
    expect(isInUse(g, ravi.id)).toBe(false);
    expect(asGroup(removeParticipant(g, ravi.id)).participants).toHaveLength(1);
  });
});

describe('expenses and settlements', () => {
  const base = (): ProjectGroup => asGroup(addParticipant(emptyGroup('Ashwin'), 'Ravi'));
  const [a, r] = base().participants.map((p) => p.id);
  void a;
  void r;

  it('save adds a new expense and replaces an edited one', () => {
    const g = base();
    const [me, ravi] = g.participants.map((p) => p.id) as [string, string];
    const e = {
      id: 'e1',
      date: '2027-03-10',
      title: 'Dinner',
      totalPaise: 1000,
      payers: [{ participantId: me, paidPaise: 1000 }],
      splitMode: 'EQUAL' as const,
      shares: [me, ravi].map((participantId) => ({ participantId, weight: 1 })),
    };
    const one = saveExpense(g, e);
    expect(one.expenses).toHaveLength(1);
    const edited = saveExpense(one, { ...e, title: 'Late dinner' });
    expect(edited.expenses).toHaveLength(1);
    expect(edited.expenses[0]!.title).toBe('Late dinner');
    expect(deleteExpense(edited, 'e1', NOW).expenses[0]!.deletedAt).toBe(NOW.toISOString());
    expect(deleteExpense(edited, 'other', NOW).expenses[0]!.deletedAt).toBeUndefined();
  });

  it('settlements are added, refused when nonsense, and voided rather than edited', () => {
    const g = base();
    const [me, ravi] = g.participants.map((p) => p.id) as [string, string];
    expect(
      problem(
        addSettlement(g, {
          fromId: me,
          toId: me,
          amountPaise: 100,
          method: 'CASH',
          today: '2027-03-12',
        }),
      ),
    ).toBe('Choose two different people.');
    expect(
      problem(
        addSettlement(g, {
          fromId: me,
          toId: ravi,
          amountPaise: 0,
          method: 'CASH',
          today: '2027-03-12',
        }),
      ),
    ).toBe('Enter an amount above zero.');
    expect(
      problem(
        addSettlement(g, {
          fromId: me,
          toId: ravi,
          amountPaise: 1.5,
          method: 'CASH',
          today: '2027-03-12',
        }),
      ),
    ).toBe('Enter an amount above zero.');
    const paid = asGroup(
      addSettlement(g, {
        fromId: ravi,
        toId: me,
        amountPaise: 45_000,
        method: 'UPI',
        today: '2027-03-12',
      }),
    );
    expect(paid.settlements[0]).toMatchObject({
      fromId: ravi,
      toId: me,
      amountPaise: 45_000,
      method: 'UPI',
      date: '2027-03-12',
    });
    expect(isInUse(paid, ravi)).toBe(true);
    const voided = voidSettlement(paid, paid.settlements[0]!.id, NOW);
    expect(voided.settlements[0]!.voidedAt).toBe(NOW.toISOString());
    expect(isInUse(voided, ravi)).toBe(false);
    expect(voidSettlement(paid, 'other', NOW).settlements[0]!.voidedAt).toBeUndefined();
  });
});

describe('from a recorded payment', () => {
  const txn = (over: Partial<TransactionDto> = {}) =>
    ({
      id: 't1',
      type: 'EXPENSE',
      amountPaise: 240_000,
      merchant: 'HOTEL SEA VIEW',
      occurredAt: '2027-03-11T20:30:00+05:30',
      ...over,
    }) as TransactionDto;

  it('makes an expense you paid, shared equally by everyone, linked to the payment', () => {
    const g = asGroup(addParticipant(emptyGroup('Ashwin'), 'Ravi'));
    const expense = expenseFromTransaction(g, txn())!;
    expect(expense).toMatchObject({
      title: 'HOTEL SEA VIEW',
      date: '2027-03-11',
      totalPaise: 240_000,
      splitMode: 'EQUAL',
      linkedTransactionId: 't1',
    });
    expect(expense.payers).toEqual([{ participantId: g.participants[0]!.id, paidPaise: 240_000 }]);
    expect(expense.shares).toHaveLength(2);

    const withExpense = saveExpense(g, expense);
    expect(linkedTransactionIds(withExpense)).toEqual(new Set(['t1']));
    expect(linkedTransactionIds(deleteExpense(withExpense, expense.id, NOW)).size).toBe(0);
  });

  it('falls back to the note, then a plain name, and refuses income and groups with no owner', () => {
    const g = emptyGroup('Ashwin');
    expect(expenseFromTransaction(g, txn({ merchant: null, note: 'Taxi' }))!.title).toBe('Taxi');
    expect(expenseFromTransaction(g, txn({ merchant: null, note: null }))!.title).toBe('Payment');
    expect(expenseFromTransaction(g, txn({ type: 'INCOME' }))).toBeNull();
    const noOwner: ProjectGroup = {
      ...g,
      participants: [{ ...g.participants[0]!, isOwner: false }],
    };
    expect(expenseFromTransaction(noOwner, txn())).toBeNull();
  });
});
