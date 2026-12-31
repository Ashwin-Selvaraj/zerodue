'use client';

import {
  cycleOf,
  isoDateIST,
  monthlySaving,
  savingsStatus,
  type AlertSensitivity,
  type Cycle,
  type MeResponse,
  type MonthlySaving,
  type SavingsStatus,
  type UserSettingsDto,
} from '@zerodue/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { request } from './api';
import { getDb, readMeta, writeMeta } from './db';

const SETTINGS_KEY = 'userSettings';

export interface PlanView {
  settings: UserSettingsDto;
  cycle: Cycle;
  saving: MonthlySaving | null;
  fixedBillsPaise: number;
  status: SavingsStatus;
}

const istStart = (date: string): string => new Date(`${date}T00:00:00+05:30`).toISOString();

/**
 * Works the plan out from the copy on this device, with the same rules the server uses for its
 * warnings: income, minus bills and EMIs due this cycle, minus what is set aside for the target.
 */
export async function computePlan(
  settings: UserSettingsDto,
  today: string,
): Promise<PlanView | null> {
  if (settings.monthlyIncomePaise === null) return null;
  const db = getDb();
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

  const [occurrences, loans, transactions, projects] = await Promise.all([
    db.occurrences.toArray(),
    db.loans.toArray(),
    db.transactions
      .where('occurredAt')
      .between(
        istStart(cycle.start),
        new Date(new Date(istStart(cycle.end)).getTime() + 86_400_000).toISOString(),
        true,
        false,
      )
      .toArray(),
    db.projects.toArray(),
  ]);

  const bills = occurrences
    .filter((o) => !o.deletedAt && o.status !== 'SKIPPED')
    .filter((o) => o.dueDate >= cycle.start && o.dueDate <= cycle.end)
    .reduce(
      (sum, o) =>
        sum +
        (o.status === 'PAID'
          ? (o.paidAmountPaise ?? o.expectedAmountPaise)
          : o.expectedAmountPaise),
      0,
    );
  const emis = loans
    .filter((l) => !l.deletedAt && l.status === 'ACTIVE' && l.kind === 'EMI')
    .reduce((sum, l) => sum + (l.emiPaise ?? 0), 0);

  const apart = new Set(projects.filter((p) => !p.countsTowardBudget).map((p) => p.id));
  const spentPaise = transactions
    .filter(
      (t) =>
        !t.deletedAt &&
        t.type === 'EXPENSE' &&
        t.status !== 'IGNORED' &&
        !t.occurrenceId &&
        !t.loanId &&
        !t.receivableId &&
        !t.goalContributionId &&
        !t.oneOff &&
        !(t.projectId && apart.has(t.projectId)),
    )
    .reduce((sum, t) => sum + t.amountPaise, 0);

  const fixedBillsPaise = bills + emis;
  return {
    settings,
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

/** The savings settings kept on this device, so the plan works offline. */
export function useSavingsSettings(): UserSettingsDto | null | undefined {
  const cached = useLiveQuery(
    async () => (await readMeta<UserSettingsDto>(SETTINGS_KEY)) ?? null,
    [],
  );
  // refresh from the server whenever the screen opens and there is a connection
  useEffect(() => {
    void refreshSettings().catch(() => undefined); // offline: keep what is stored
  }, []);
  return cached;
}

export async function refreshSettings(): Promise<UserSettingsDto> {
  const me = await request<MeResponse>('/me');
  await writeMeta(SETTINGS_KEY, me.settings);
  return me.settings;
}

/** Saves settings on the server (they drive its warnings) and keeps a copy here. Needs a connection. */
export async function saveSettings(patch: Partial<UserSettingsDto>): Promise<UserSettingsDto> {
  const saved = await request<UserSettingsDto>('/me/settings', { method: 'PATCH', body: patch });
  await writeMeta(SETTINGS_KEY, saved);
  return saved;
}

/** The plan for today: null when no income is set yet, undefined while loading. */
export function useSavingsPlan(): PlanView | null | undefined {
  const settings = useSavingsSettings();
  return useLiveQuery(async () => {
    if (!settings) return null;
    return computePlan(settings, isoDateIST(new Date()));
  }, [settings]);
}
