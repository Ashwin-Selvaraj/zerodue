/**
 * Savings target and monthly "left to spend".
 *
 * Pay yourself first: each month the savings contribution comes out before anything is spent, and
 * what remains after fixed bills is the spending room ("pool"). The headline number is how much of
 * that room is left, with a per-day pace under it. There is no prediction or learning in here, only
 * arithmetic, so the same inputs always give the same answer.
 *
 * Money is integer paise and dates are `YYYY-MM-DD` strings (IST calendar dates).
 */

export type AlertSensitivity = 'OFF' | 'RELAXED' | 'BALANCED' | 'EARLY';
export type AlertLevel = 'ok' | 'headsUp' | 'close' | 'over';

export const ALERT_RANK: Record<AlertLevel, number> = { ok: 0, headsUp: 1, close: 2, over: 3 };

/** Share of the spending room used (percent) at which each warning starts, and the pace trigger. */
const THRESHOLDS: Record<
  Exclude<AlertSensitivity, 'OFF'>,
  { headsUp: number; close: number; pace: number | null }
> = {
  RELAXED: { headsUp: 85, close: 95, pace: null },
  BALANCED: { headsUp: 75, close: 90, pace: 1.1 },
  EARLY: { headsUp: 60, close: 80, pace: 1.0 },
};

/** The pace trigger only counts from this day of the cycle, when there is enough to extrapolate from. */
export const PACE_FROM_DAY = 7;

const pad = (n: number): string => String(n).padStart(2, '0');

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const dateAt = (year: number, month: number, day: number): string =>
  `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;

function shiftMonth(year: number, month: number, by: number): [number, number] {
  const total = year * 12 + (month - 1) + by;
  return [Math.floor(total / 12), (total % 12) + 1];
}

export interface Cycle {
  /** `YYYY-MM` of the day the cycle starts. */
  key: string;
  start: string;
  /** The last day of the cycle. */
  end: string;
  days: number;
}

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** The spending cycle that contains `today`. A start day of 1 is the calendar month. */
export function cycleOf(today: string, startDay: number): Cycle {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const startsThisMonth = day >= Math.min(startDay, daysInMonth(year, month));
  const [sy, sm] = startsThisMonth ? [year, month] : shiftMonth(year, month, -1);
  const [ny, nm] = shiftMonth(sy, sm, 1);
  const start = dateAt(sy, sm, startDay);
  const next = dateAt(ny, nm, startDay);
  const days = dayNumber(next) - dayNumber(start);
  const end = new Date((dayNumber(next) - 1) * 86_400_000).toISOString().slice(0, 10);
  return { key: `${sy}-${pad(sm)}`, start, end, days };
}

export interface SavingsGoal {
  targetPaise: number;
  savedPaise: number;
  /** The month the money must be saved by, `YYYY-MM`. That month's cycle is the last one. */
  deadlineMonth: string;
}

export interface MonthlySaving {
  /** Cycles left including the current one, at least 1. */
  monthsLeft: number;
  /** What to set aside each cycle, rounded up so the goal is never short by a rupee. */
  monthlyPaise: number;
  remainingPaise: number;
  /** The goal is already met. */
  done: boolean;
}

export function monthlySaving(goal: SavingsGoal, cycleKey: string): MonthlySaving {
  const [cy, cm] = cycleKey.split('-').map(Number) as [number, number];
  const [dy, dm] = goal.deadlineMonth.split('-').map(Number) as [number, number];
  const monthsLeft = Math.max(1, (dy - cy) * 12 + (dm - cm) + 1);
  const remainingPaise = Math.max(0, goal.targetPaise - goal.savedPaise);
  return {
    monthsLeft,
    monthlyPaise: Math.ceil(remainingPaise / monthsLeft),
    remainingPaise,
    done: remainingPaise === 0,
  };
}

export interface SavingsInput {
  /** What you expect to receive this cycle. */
  plannedIncomePaise: number;
  /** Bills and EMIs due this cycle, paid or not yet. */
  fixedBillsPaise: number;
  /** The amount to set aside this cycle. */
  savingPaise: number;
  /** Everyday spending so far this cycle (not bills, EMIs, transfers or one-offs). */
  spentPaise: number;
  today: string;
  cycle: Cycle;
  sensitivity: AlertSensitivity;
}

export interface SavingsStatus {
  /** Income minus fixed bills minus the savings amount: what is free to spend. Can be negative. */
  poolPaise: number;
  spentPaise: number;
  /** What is left of the pool, never below zero. */
  leftPaise: number;
  /** How far over the pool, zero when not over. */
  overPaise: number;
  usedPercent: number;
  /** 1 on the first day of the cycle. */
  dayOfCycle: number;
  /** Days left including today. */
  daysLeft: number;
  /** What you can spend each remaining day, rounded down. */
  dailyPacePaise: number;
  /** Where spending ends up if the pace so far continues, or null before there is enough to tell. */
  projectedPaise: number | null;
  /** False when income does not cover bills plus the savings amount. */
  feasible: boolean;
  level: AlertLevel;
}

export function savingsStatus(input: SavingsInput): SavingsStatus {
  const { cycle, today, spentPaise } = input;
  const poolPaise = input.plannedIncomePaise - input.fixedBillsPaise - input.savingPaise;
  const feasible = poolPaise > 0;
  const dayOfCycle = Math.min(
    cycle.days,
    Math.max(1, dayNumber(today) - dayNumber(cycle.start) + 1),
  );
  const daysLeft = cycle.days - dayOfCycle + 1;
  const leftPaise = Math.max(0, poolPaise - spentPaise);
  const overPaise = Math.max(0, spentPaise - Math.max(0, poolPaise));
  const usedPercent = feasible
    ? Math.floor((spentPaise * 100) / poolPaise)
    : spentPaise > 0
      ? 100
      : 0;
  const projectedPaise =
    dayOfCycle >= PACE_FROM_DAY ? Math.round((spentPaise / dayOfCycle) * cycle.days) : null;

  let level: AlertLevel = 'ok';
  if (input.sensitivity !== 'OFF' && spentPaise > 0) {
    const t = THRESHOLDS[input.sensitivity];
    if (!feasible || spentPaise >= poolPaise) level = 'over';
    else if (usedPercent >= t.close) level = 'close';
    else if (
      usedPercent >= t.headsUp ||
      (t.pace !== null && projectedPaise !== null && projectedPaise >= poolPaise * t.pace)
    ) {
      level = 'headsUp';
    }
  }

  return {
    poolPaise,
    spentPaise,
    leftPaise,
    overPaise,
    usedPercent,
    dayOfCycle,
    daysLeft,
    dailyPacePaise: Math.floor(leftPaise / daysLeft),
    projectedPaise,
    feasible,
    level,
  };
}

/** What was last warned about in a cycle. */
export interface AlertMemory {
  cycleKey: string;
  level: AlertLevel;
  /** When it was sent, `YYYY-MM-DD`. */
  on: string;
  /** Spending at that time, for the "still overspending" reminder. */
  spentPaise: number;
  /** Reminders sent after reaching `over` in this cycle. */
  reminders: number;
}

export interface AlertDecision {
  /** The warning to send now, or null. */
  send: AlertLevel | null;
  /** What to remember afterwards. */
  memory: AlertMemory;
  /** True when this is a repeat reminder after already being over, not a new level. */
  reminder: boolean;
}

/** A reminder after "over" needs this much new spending and this many days since the last warning. */
export const REMINDER_MIN_NEW_SPEND_PAISE = 50_000;
export const REMINDER_MIN_DAYS = 7;
export const MAX_REMINDERS_PER_CYCLE = 2;

/**
 * Decides whether this payment deserves a warning. Each level is sent once per cycle, a payment
 * that crosses several levels sends only the highest, a refund that brings spending back under a
 * level re-arms it, and after "over" there is at most a weekly reminder when real new spending
 * has happened.
 */
export function decideAlert(
  status: SavingsStatus,
  cycleKey: string,
  today: string,
  previous: AlertMemory | null,
): AlertDecision {
  const fresh: AlertMemory = { cycleKey, level: 'ok', on: today, spentPaise: 0, reminders: 0 };
  const last = previous && previous.cycleKey === cycleKey ? previous : fresh;

  if (ALERT_RANK[status.level] < ALERT_RANK[last.level]) {
    // spending came back down (a refund): re-arm so crossing the level again warns again
    return { send: null, memory: { ...last, level: status.level }, reminder: false };
  }
  if (ALERT_RANK[status.level] > ALERT_RANK[last.level]) {
    return {
      send: status.level,
      memory: {
        cycleKey,
        level: status.level,
        on: today,
        spentPaise: status.spentPaise,
        reminders: 0,
      },
      reminder: false,
    };
  }
  if (
    status.level === 'over' &&
    last.reminders < MAX_REMINDERS_PER_CYCLE &&
    status.spentPaise - last.spentPaise >= REMINDER_MIN_NEW_SPEND_PAISE &&
    dayNumber(today) - dayNumber(last.on) >= REMINDER_MIN_DAYS
  ) {
    return {
      send: 'over',
      memory: { ...last, on: today, spentPaise: status.spentPaise, reminders: last.reminders + 1 },
      reminder: true,
    };
  }
  return { send: null, memory: last, reminder: false };
}

const rupees = (paise: number): string => {
  const whole = Math.round(paise / 100).toString();
  if (whole.length <= 3) return `₹${whole}`;
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `₹${rest},${last3}`;
};

export interface AlertText {
  title: string;
  body: string;
}

/** Plain, specific wording: the numbers, what changed and what to do, never blame. */
export function alertText(status: SavingsStatus, level: Exclude<AlertLevel, 'ok'>): AlertText {
  const days = `${status.daysLeft} day${status.daysLeft === 1 ? '' : 's'}`;
  if (!status.feasible) {
    return {
      title: 'Your savings plan does not fit your income',
      body: 'Income after bills leaves nothing to spend once your savings amount is set aside. Lower the savings amount or move the deadline in Savings.',
    };
  }
  if (level === 'over') {
    return {
      title: 'You have used up this month’s spending room',
      body: `You are ${rupees(status.overPaise)} over your ${rupees(status.poolPaise)} room with ${days} left. Spending more now eats into your savings: see Savings for options.`,
    };
  }
  if (level === 'close') {
    return {
      title: `${rupees(status.leftPaise)} of spending room left`,
      body: `${status.usedPercent}% of your room is used with ${days} to go. About ${rupees(status.dailyPacePaise)} a day keeps your savings on track.`,
    };
  }
  return {
    title: 'Spending a little faster than planned',
    body: `${status.usedPercent}% of your ${rupees(status.poolPaise)} room is used and ${days} are left. About ${rupees(status.dailyPacePaise)} a day keeps you on track.`,
  };
}
