import { describe, expect, it } from 'vitest';
import {
  alertText,
  cycleOf,
  decideAlert,
  monthlySaving,
  savingsStatus,
  type AlertMemory,
  type SavingsInput,
} from './savings';

const rs = (n: number) => n * 100;

describe('cycleOf', () => {
  it('is the calendar month when the cycle starts on the 1st', () => {
    expect(cycleOf('2027-01-15', 1)).toEqual({
      key: '2027-01',
      start: '2027-01-01',
      end: '2027-01-31',
      days: 31,
    });
    expect(cycleOf('2027-02-28', 1)).toMatchObject({ end: '2027-02-28', days: 28 });
  });

  it('follows a salary day', () => {
    expect(cycleOf('2027-01-15', 5)).toEqual({
      key: '2027-01',
      start: '2027-01-05',
      end: '2027-02-04',
      days: 31,
    });
    // before the salary day we are still in last month's cycle, even across the year end
    expect(cycleOf('2027-01-03', 5)).toEqual({
      key: '2026-12',
      start: '2026-12-05',
      end: '2027-01-04',
      days: 31,
    });
    expect(cycleOf('2027-01-05', 5).key).toBe('2027-01');
  });

  it('clamps a start day that a short month does not have', () => {
    expect(cycleOf('2027-02-28', 31)).toMatchObject({ start: '2027-02-28', end: '2027-03-30' });
    expect(cycleOf('2027-03-10', 31)).toMatchObject({ key: '2027-02', start: '2027-02-28' });
  });
});

describe('monthlySaving', () => {
  it('spreads what is left over the cycles left, rounding up', () => {
    const goal = { targetPaise: rs(100_000), savedPaise: 0, deadlineMonth: '2027-06' };
    expect(monthlySaving(goal, '2027-01')).toEqual({
      monthsLeft: 6,
      monthlyPaise: 1_666_667, // ₹16,666.67 rounded up
      remainingPaise: rs(100_000),
      done: false,
    });
  });

  it('counts what is already saved and never goes below one cycle', () => {
    const goal = { targetPaise: rs(100_000), savedPaise: rs(40_000), deadlineMonth: '2027-03' };
    expect(monthlySaving(goal, '2027-01')).toMatchObject({
      monthsLeft: 3,
      monthlyPaise: rs(20_000),
    });
    expect(monthlySaving(goal, '2027-05')).toMatchObject({
      monthsLeft: 1,
      monthlyPaise: rs(60_000),
    });
  });

  it('is done when the target is met', () => {
    const goal = { targetPaise: rs(1000), savedPaise: rs(1500), deadlineMonth: '2027-06' };
    expect(monthlySaving(goal, '2027-01')).toMatchObject({ done: true, monthlyPaise: 0 });
  });
});

describe('savingsStatus', () => {
  const base = (over: Partial<SavingsInput> = {}): SavingsInput => ({
    plannedIncomePaise: rs(60_000),
    fixedBillsPaise: rs(29_000),
    savingPaise: rs(16_667),
    spentPaise: 0,
    today: '2027-01-01',
    cycle: cycleOf('2027-01-01', 1),
    sensitivity: 'BALANCED',
    ...over,
  });

  it('works out the spending room and the daily pace', () => {
    const status = savingsStatus(base());
    expect(status).toMatchObject({
      poolPaise: rs(14_333),
      leftPaise: rs(14_333),
      overPaise: 0,
      dayOfCycle: 1,
      daysLeft: 31,
      dailyPacePaise: 46_235, // ₹462.35 a day, rounded down
      feasible: true,
      level: 'ok',
      projectedPaise: null,
    });
  });

  it('updates the pace as money is spent', () => {
    const status = savingsStatus(base({ today: '2027-01-11', spentPaise: rs(5_500) }));
    expect(status).toMatchObject({
      leftPaise: rs(8_833),
      daysLeft: 21,
      usedPercent: 38,
      dailyPacePaise: Math.floor(rs(8_833) / 21),
      level: 'ok',
    });
  });

  it('warns at the thresholds for each sensitivity', () => {
    const at = (percent: number, sensitivity: SavingsInput['sensitivity']) =>
      savingsStatus(
        base({
          today: '2027-01-02', // too early for the pace trigger
          spentPaise: Math.floor((rs(14_333) * percent) / 100),
          sensitivity,
        }),
      ).level;
    expect(at(74, 'BALANCED')).toBe('ok');
    expect(at(75, 'BALANCED')).toBe('headsUp');
    expect(at(90, 'BALANCED')).toBe('close');
    expect(at(100, 'BALANCED')).toBe('over');
    expect(at(60, 'EARLY')).toBe('headsUp');
    expect(at(80, 'EARLY')).toBe('close');
    expect(at(84, 'RELAXED')).toBe('ok');
    expect(at(85, 'RELAXED')).toBe('headsUp');
    expect(at(95, 'RELAXED')).toBe('close');
    expect(at(99, 'OFF')).toBe('ok');
    expect(at(150, 'OFF')).toBe('ok');
  });

  it('warns early when the pace points past the room, but only from day 7', () => {
    // ₹7,000 in 10 days projects to ₹21,700 for the month, above the ₹14,333 room
    const fast = savingsStatus(base({ today: '2027-01-10', spentPaise: rs(7_000) }));
    expect(fast.projectedPaise).toBe(rs(21_700));
    expect(fast.level).toBe('headsUp');
    // the same spending on day 3 says nothing: there is too little to extrapolate from
    expect(savingsStatus(base({ today: '2027-01-03', spentPaise: rs(7_000) })).level).toBe('ok');
    // relaxed never uses the pace trigger
    expect(
      savingsStatus(base({ today: '2027-01-10', spentPaise: rs(7_000), sensitivity: 'RELAXED' }))
        .level,
    ).toBe('ok');
  });

  it('reports how far over the room you are, and shows no negative allowance', () => {
    const status = savingsStatus(base({ today: '2027-01-20', spentPaise: rs(16_000) }));
    expect(status).toMatchObject({
      level: 'over',
      leftPaise: 0,
      overPaise: rs(1_667),
      dailyPacePaise: 0,
    });
  });

  it('says so when income does not cover bills plus savings', () => {
    const status = savingsStatus(base({ plannedIncomePaise: rs(33_000), spentPaise: rs(100) }));
    expect(status).toMatchObject({
      feasible: false,
      poolPaise: rs(-12_667),
      leftPaise: 0,
      level: 'over',
    });
    expect(status.usedPercent).toBe(100);
    expect(savingsStatus(base({ plannedIncomePaise: rs(33_000) }))).toMatchObject({
      usedPercent: 0,
      level: 'ok',
    });
  });

  it('keeps the day inside the cycle', () => {
    expect(savingsStatus(base({ today: '2027-02-15' })).dayOfCycle).toBe(31);
    expect(savingsStatus(base({ today: '2026-12-20' })).dayOfCycle).toBe(1);
  });
});

describe('decideAlert', () => {
  const status = (level: 'ok' | 'headsUp' | 'close' | 'over', spentPaise = 0) => ({
    ...savingsStatus({
      plannedIncomePaise: rs(60_000),
      fixedBillsPaise: rs(29_000),
      savingPaise: rs(16_667),
      spentPaise,
      today: '2027-01-10',
      cycle: cycleOf('2027-01-10', 1),
      sensitivity: 'BALANCED',
    }),
    level,
  });

  it('sends each level once, the highest when several are crossed', () => {
    const first = decideAlert(status('headsUp', rs(11_000)), '2027-01', '2027-01-10', null);
    expect(first).toMatchObject({ send: 'headsUp', reminder: false });
    expect(first.memory.level).toBe('headsUp');

    const again = decideAlert(status('headsUp', rs(11_500)), '2027-01', '2027-01-12', first.memory);
    expect(again.send).toBeNull();

    const jump = decideAlert(status('over', rs(15_000)), '2027-01', '2027-01-14', first.memory);
    expect(jump.send).toBe('over');
  });

  it('starts fresh in a new cycle', () => {
    const old: AlertMemory = {
      cycleKey: '2026-12',
      level: 'over',
      on: '2026-12-28',
      spentPaise: rs(20_000),
      reminders: 1,
    };
    expect(decideAlert(status('headsUp', rs(11_000)), '2027-01', '2027-01-10', old).send).toBe(
      'headsUp',
    );
  });

  it('re-arms a level after a refund brings spending back down', () => {
    const memory: AlertMemory = {
      cycleKey: '2027-01',
      level: 'close',
      on: '2027-01-10',
      spentPaise: rs(13_000),
      reminders: 0,
    };
    const refunded = decideAlert(status('ok', rs(5_000)), '2027-01', '2027-01-11', memory);
    expect(refunded).toMatchObject({ send: null });
    expect(refunded.memory.level).toBe('ok');
    expect(
      decideAlert(status('close', rs(13_000)), '2027-01', '2027-01-12', refunded.memory).send,
    ).toBe('close');
  });

  it('reminds at most weekly, twice a cycle, and only after real new spending', () => {
    const over: AlertMemory = {
      cycleKey: '2027-01',
      level: 'over',
      on: '2027-01-10',
      spentPaise: rs(15_000),
      reminders: 0,
    };
    // too soon
    expect(decideAlert(status('over', rs(16_000)), '2027-01', '2027-01-14', over).send).toBeNull();
    // a week later but only a little more spending
    expect(decideAlert(status('over', rs(15_200)), '2027-01', '2027-01-18', over).send).toBeNull();
    // a week later and more than ₹500 of new spending
    const reminded = decideAlert(status('over', rs(15_600)), '2027-01', '2027-01-18', over);
    expect(reminded).toMatchObject({ send: 'over', reminder: true });
    expect(reminded.memory.reminders).toBe(1);
    // the second, then no more
    const second = decideAlert(
      status('over', rs(17_000)),
      '2027-01',
      '2027-01-26',
      reminded.memory,
    );
    expect(second.send).toBe('over');
    expect(
      decideAlert(status('over', rs(19_000)), '2027-02', '2027-02-02', second.memory).send,
    ).toBe('over'); // new cycle: fresh
    expect(
      decideAlert(status('over', rs(19_000)), '2027-01', '2027-02-02', second.memory).send,
    ).toBeNull();
  });
});

describe('alertText', () => {
  const inputs = (over = {}) =>
    savingsStatus({
      plannedIncomePaise: rs(60_000),
      fixedBillsPaise: rs(29_000),
      savingPaise: rs(16_667),
      spentPaise: rs(11_000),
      today: '2027-01-27',
      cycle: cycleOf('2027-01-27', 1),
      sensitivity: 'BALANCED',
      ...over,
    });

  it('names the numbers and what to do, without blame', () => {
    const heads = alertText(inputs(), 'headsUp');
    expect(heads.title).toBe('Spending a little faster than planned');
    expect(heads.body).toContain('76% of your ₹14,333 room is used');
    expect(heads.body).toContain('5 days are left');

    const close = alertText(inputs({ spentPaise: rs(13_000) }), 'close');
    expect(close.title).toBe('₹1,333 of spending room left');

    const over = alertText(inputs({ spentPaise: rs(15_000), today: '2027-01-31' }), 'over');
    expect(over.title).toBe('You have used up this month’s spending room');
    expect(over.body).toContain('₹667 over your ₹14,333 room with 1 day left');
  });

  it('explains an infeasible plan instead', () => {
    const text = alertText(inputs({ plannedIncomePaise: rs(33_000) }), 'over');
    expect(text.title).toBe('Your savings plan does not fit your income');
  });

  it('groups lakhs the Indian way', () => {
    const text = alertText(
      inputs({
        plannedIncomePaise: rs(500_000),
        spentPaise: rs(290_000),
        fixedBillsPaise: 0,
        savingPaise: 0,
      }),
      'headsUp',
    );
    expect(text.body).toContain('₹5,00,000 room');
  });
});
