import { describe, expect, it } from 'vitest';
import {
  cardCycles,
  cycleKeyFor,
  statementQuestion,
  windowOf,
  withStatementDate,
  type CardSettings,
} from './cards';

const card = (statementDates: string[] = []): CardSettings => ({
  windowStartDay: 20,
  windowEndDay: 24,
  dueDay: 5,
  statementDates,
});

describe('cycleKeyFor', () => {
  it('puts purchases before the window in this month and after it in the next', () => {
    expect(cycleKeyFor(card(), '2027-01-01')).toBe('2027-01');
    expect(cycleKeyFor(card(), '2027-01-19')).toBe('2027-01');
    expect(cycleKeyFor(card(), '2027-01-25')).toBe('2027-02');
    expect(cycleKeyFor(card(), '2027-01-31')).toBe('2027-02');
  });

  it('keeps purchases inside the window with this month until the statement is confirmed', () => {
    for (const day of ['20', '22', '24'])
      expect(cycleKeyFor(card(), `2027-01-${day}`)).toBe('2027-01');
  });

  it('sends later purchases to the next statement once the real date is confirmed', () => {
    const confirmed = card(['2027-01-21']);
    expect(cycleKeyFor(confirmed, '2027-01-20')).toBe('2027-01');
    expect(cycleKeyFor(confirmed, '2027-01-21')).toBe('2027-01'); // on the statement day itself
    expect(cycleKeyFor(confirmed, '2027-01-22')).toBe('2027-02');
    expect(cycleKeyFor(confirmed, '2027-01-24')).toBe('2027-02');
  });

  it('copes with a statement that came later than usual or earlier than the window', () => {
    expect(cycleKeyFor(card(['2027-01-23']), '2027-01-23')).toBe('2027-01');
    expect(cycleKeyFor(card(['2027-01-23']), '2027-01-24')).toBe('2027-02');
    expect(cycleKeyFor(card(['2027-01-18']), '2027-01-19')).toBe('2027-02');
  });

  it('crosses the year end', () => {
    expect(cycleKeyFor(card(), '2026-12-28')).toBe('2027-01');
    expect(cycleKeyFor(card(['2026-12-21']), '2026-12-22')).toBe('2027-01');
  });

  it('uses the confirmed dates of earlier months for old purchases', () => {
    const history = card(['2027-01-21', '2027-02-23']);
    expect(cycleKeyFor(history, '2027-02-10')).toBe('2027-02');
    expect(cycleKeyFor(history, '2027-02-22')).toBe('2027-02');
    expect(cycleKeyFor(history, '2027-02-24')).toBe('2027-03');
  });
});

describe('statementQuestion', () => {
  it('asks only inside the window and only until the statement is confirmed', () => {
    expect(statementQuestion(card(), '2027-01-19')).toBeNull();
    expect(statementQuestion(card(), '2027-01-20')).toBe('2027-01');
    expect(statementQuestion(card(), '2027-01-24')).toBe('2027-01');
    expect(statementQuestion(card(), '2027-01-25')).toBeNull();
    expect(statementQuestion(card(['2027-01-21']), '2027-01-22')).toBeNull();
  });
});

describe('withStatementDate', () => {
  it('adds a date once and keeps the list in order', () => {
    expect(withStatementDate(['2027-02-21'], '2027-01-22')).toEqual(['2027-01-22', '2027-02-21']);
    expect(withStatementDate(['2027-01-22'], '2027-01-22')).toEqual(['2027-01-22']);
  });
});

describe('windowOf', () => {
  it('clamps to short months and never ends before it starts', () => {
    const late: CardSettings = { ...card(), windowStartDay: 29, windowEndDay: 31 };
    expect(windowOf(late, '2027-02')).toEqual({ start: '2027-02-28', end: '2027-02-28' });
    expect(windowOf({ ...card(), windowEndDay: 10 }, '2027-01').end).toBe('2027-01-20');
  });
});

describe('cardCycles', () => {
  const purchases = [
    { date: '2027-01-05', amountPaise: 100_000 },
    { date: '2027-01-18', amountPaise: 50_000 },
    { date: '2027-01-23', amountPaise: 20_000 }, // in the window
    { date: '2027-01-28', amountPaise: 30_000 },
  ];

  it('groups spending by statement and projects due dates before the statement is confirmed', () => {
    const cycles = cardCycles(card(), purchases, [], '2027-01-10');
    expect(cycles.map((c) => [c.key, c.spendPaise, c.status])).toEqual([
      ['2027-01', 170_000, 'open'],
      ['2027-02', 30_000, 'open'],
    ]);
    // latest it could be generated is the 24th, so the bill is due on 5 February at the earliest
    expect(cycles[0]!.dueDate).toBe('2027-02-05');
    expect(cycles[0]!.dueState).toBe('notBilled');
  });

  it('shows the window as undecided while today is inside it', () => {
    const [first] = cardCycles(card(), purchases, [], '2027-01-22');
    expect(first!.status).toBe('undecided');
  });

  it('moves later purchases to the next bill once the statement is confirmed', () => {
    const cycles = cardCycles(card(['2027-01-21']), purchases, [], '2027-01-29');
    expect(cycles.map((c) => [c.key, c.spendPaise, c.status])).toEqual([
      ['2027-01', 150_000, 'billed'],
      ['2027-02', 50_000, 'open'],
    ]);
    expect(cycles[0]).toMatchObject({ statementDate: '2027-01-21', dueDate: '2027-02-05' });
  });

  it('applies payments to the oldest bill first and flags overdue bills', () => {
    const settings = card(['2027-01-21', '2027-02-21']);
    const spend = [
      { date: '2027-01-10', amountPaise: 100_000 },
      { date: '2027-02-10', amountPaise: 60_000 },
    ];
    const unpaid = cardCycles(settings, spend, [], '2027-02-03');
    expect(unpaid[0]).toMatchObject({ dueState: 'upcoming', remainingPaise: 100_000 });

    const late = cardCycles(settings, spend, [], '2027-02-06');
    expect(late[0]!.dueState).toBe('overdue');

    const partly = cardCycles(
      settings,
      spend,
      [{ date: '2027-02-03', amountPaise: 130_000 }],
      '2027-02-25',
    );
    expect(partly[0]).toMatchObject({ paidPaise: 100_000, remainingPaise: 0, dueState: 'paid' });
    expect(partly[1]).toMatchObject({ paidPaise: 30_000, remainingPaise: 30_000 });
  });

  it('does not count a bill as paid before it is billed, and handles refunds', () => {
    const cycles = cardCycles(
      card(),
      [
        { date: '2027-01-05', amountPaise: 100_000 },
        { date: '2027-01-06', amountPaise: -20_000 },
      ],
      [{ date: '2027-01-07', amountPaise: 500_000 }],
      '2027-01-10',
    );
    expect(cycles[0]).toMatchObject({ spendPaise: 80_000, paidPaise: 0, dueState: 'notBilled' });
  });

  it('puts the due date in the same month when the due day is after the statement day', () => {
    const [first] = cardCycles(
      { ...card(['2027-01-21']), dueDay: 28 },
      [{ date: '2027-01-05', amountPaise: 10_000 }],
      [],
      '2027-01-22',
    );
    expect(first!.dueDate).toBe('2027-01-28');
  });

  it('treats an unconfirmed window that has passed as billed', () => {
    const [first] = cardCycles(
      card(),
      [{ date: '2027-01-05', amountPaise: 10_000 }],
      [],
      '2027-01-26',
    );
    expect(first).toMatchObject({ status: 'billed', statementDate: null, dueDate: '2027-02-05' });
  });
});
