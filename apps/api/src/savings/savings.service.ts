import { Injectable } from '@nestjs/common';
import {
  alertText,
  cycleOf,
  decideAlert,
  isoDateIST,
  monthlySaving,
  savingsStatus,
  type AlertLevel,
  type AlertMemory,
  type AlertSensitivity,
  type Cycle,
  type MonthlySaving,
  type SavingsStatus,
} from '@zerodue/shared';
import { Clock } from '../common/clock';
import { PrismaService } from '../prisma/prisma.service';

export interface PlanView {
  cycle: Cycle;
  /** What to set aside this cycle, or null when no target is set. */
  saving: MonthlySaving | null;
  fixedBillsPaise: number;
  status: SavingsStatus;
}

export interface SpendingWarning {
  /** Stable per cycle and level, so a repeat replaces rather than stacks on the phone. */
  id: string;
  level: Exclude<AlertLevel, 'ok'>;
  title: string;
  body: string;
}

const istStart = (date: string): Date => new Date(`${date}T00:00:00+05:30`);

/** The monthly savings plan: what is left to spend this cycle, and when to warn about it. */
@Injectable()
export class SavingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** Bills and EMIs that fall due in the cycle, paid or not. */
  private async fixedBills(userId: string, cycle: Cycle): Promise<number> {
    const [occurrences, loans] = await Promise.all([
      this.prisma.recurringOccurrence.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { not: 'SKIPPED' },
          dueDate: { gte: istStart(cycle.start), lte: istStart(cycle.end) },
        },
        select: { expectedAmountPaise: true, paidAmountPaise: true, status: true },
      }),
      this.prisma.loan.findMany({
        where: { userId, deletedAt: null, status: 'ACTIVE', kind: 'EMI', emiPaise: { not: null } },
        select: { emiPaise: true },
      }),
    ]);
    const bills = occurrences.reduce(
      (sum, o) =>
        sum +
        (o.status === 'PAID'
          ? (o.paidAmountPaise ?? o.expectedAmountPaise)
          : o.expectedAmountPaise),
      0,
    );
    return bills + loans.reduce((sum, l) => sum + (l.emiPaise ?? 0), 0);
  }

  /** Everyday spending in the cycle: not bills, EMIs, transfers, one-offs or projects kept apart. */
  private async spent(userId: string, cycle: Cycle): Promise<number> {
    const end = new Date(istStart(cycle.end).getTime() + 86_400_000);
    const total = await this.prisma.transaction.aggregate({
      _sum: { amountPaise: true },
      where: {
        userId,
        deletedAt: null,
        type: 'EXPENSE',
        status: { not: 'IGNORED' },
        occurredAt: { gte: istStart(cycle.start), lt: end },
        occurrenceId: null,
        loanId: null,
        receivableId: null,
        goalContributionId: null,
        oneOff: false,
        OR: [{ projectId: null }, { project: { countsTowardBudget: true } }],
      },
    });
    return total._sum.amountPaise ?? 0;
  }

  /** Where the plan stands today, or null when no monthly income has been entered. */
  async plan(userId: string, today = isoDateIST(this.clock.now())): Promise<PlanView | null> {
    const settings = await this.prisma.userSettings.findUnique({ where: { userId } });
    if (!settings || settings.monthlyIncomePaise === null) return null;

    const cycle = cycleOf(today, settings.cycleStartDay);
    const saving =
      settings.savingsTargetPaise !== null && settings.savingsDeadlineMonth
        ? monthlySaving(
            {
              targetPaise: settings.savingsTargetPaise,
              savedPaise: settings.savingsSavedPaise,
              deadlineMonth: settings.savingsDeadlineMonth,
            },
            cycle.key,
          )
        : null;
    const [fixedBillsPaise, spentPaise] = await Promise.all([
      this.fixedBills(userId, cycle),
      this.spent(userId, cycle),
    ]);
    return {
      cycle,
      saving,
      fixedBillsPaise,
      status: savingsStatus({
        plannedIncomePaise: settings.monthlyIncomePaise,
        fixedBillsPaise,
        savingPaise: saving?.monthlyPaise ?? 0,
        spentPaise,
        today,
        cycle,
        sensitivity: settings.alertSensitivity as AlertSensitivity,
      }),
    };
  }

  /**
   * Called when a new payment has been recorded. Returns a warning when this payment crossed a level
   * for the first time this cycle (or, if the person asked for it, whenever the room is nearly used),
   * and remembers what was sent so the same level is not sent twice.
   */
  async warningAfterPayment(
    userId: string,
    today = isoDateIST(this.clock.now()),
  ): Promise<SpendingWarning | null> {
    const view = await this.plan(userId, today);
    if (!view) return null;
    const settings = await this.prisma.userSettings.findUniqueOrThrow({ where: { userId } });
    if (settings.alertSensitivity === 'OFF') return null;

    const previous: AlertMemory | null = settings.alertCycleKey
      ? {
          cycleKey: settings.alertCycleKey,
          level: settings.alertLevel as AlertLevel,
          on: settings.alertOn ? settings.alertOn.toISOString().slice(0, 10) : today,
          spentPaise: settings.alertSpentPaise,
          reminders: settings.alertReminders,
        }
      : null;
    const decision = decideAlert(view.status, view.cycle.key, today, previous);

    await this.prisma.userSettings.update({
      where: { userId },
      data: {
        alertCycleKey: decision.memory.cycleKey,
        alertLevel: decision.memory.level,
        alertOn: new Date(`${decision.memory.on}T00:00:00.000Z`),
        alertSpentPaise: decision.memory.spentPaise,
        alertReminders: decision.memory.reminders,
      },
    });

    // by default only a level crossed (or a weekly reminder) warns; the opt-in setting warns on
    // every payment once the room is nearly used
    const level =
      decision.send ??
      (settings.alertEveryPayment && view.status.level !== 'ok' ? view.status.level : null);
    if (level === null || level === 'ok') return null;

    const text = alertText(view.status, level);
    return {
      id: `${view.cycle.key}:${level}`,
      level,
      title: text.title,
      body: text.body,
    };
  }
}
