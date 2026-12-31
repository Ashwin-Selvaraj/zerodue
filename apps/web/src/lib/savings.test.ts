import 'fake-indexeddb/auto';
import type { UserSettingsDto } from '@zerodue/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from './db';
import { computePlan } from './savings';

let n = 0;
const NOW = '2026-11-05T10:00:00.000Z';
const meta = {
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  editedAt: NOW,
  deletedAt: null,
  lastDeviceId: null,
};
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';
const APART = '33333333-3333-4333-8333-333333333333';
const rs = (n: number) => n * 100;

const settings = (over: Partial<UserSettingsDto> = {}): UserSettingsDto =>
  ({
    interestRounding: 'ROUND_HALF_UP_RUPEE',
    storeRawSms: false,
    smsSenderAllowList: [],
    dedupeWindowMins: 10,
    cashBufferPaise: 0,
    forecastMonths: 12,
    monthlyIncomePaise: rs(60_000),
    savingsTargetPaise: rs(100_000),
    savingsSavedPaise: 0,
    savingsDeadlineMonth: '2027-04',
    cycleStartDay: 1,
    alertSensitivity: 'BALANCED',
    alertEveryPayment: false,
    ...over,
  }) as UserSettingsDto;

async function spend(
  id: string,
  day: string,
  amountPaise: number,
  extra: Record<string, unknown> = {},
) {
  await getDb().transactions.put({
    id,
    type: 'EXPENSE',
    amountPaise,
    occurredAt: `2026-11-${day}T12:00:00+05:30`,
    accountId: ACCOUNT,
    source: 'MANUAL',
    status: 'POSTED',
    tags: [],
    ...meta,
    ...extra,
  } as never);
}

beforeEach(async () => {
  resetDbForTests(`savings-${++n}`);
  await getDb().projects.bulkPut([
    {
      id: APART,
      name: 'Car',
      kind: 'PURCHASE',
      status: 'ACTIVE',
      autoTagByDate: false,
      countsTowardBudget: false,
      stages: [],
      ...meta,
    },
    {
      id: PROJECT,
      name: 'Goa',
      kind: 'TRIP',
      status: 'ACTIVE',
      autoTagByDate: false,
      countsTowardBudget: true,
      stages: [],
      ...meta,
    },
  ] as never);
});

describe('computePlan', () => {
  it('has no plan until an income is entered', async () => {
    expect(await computePlan(settings({ monthlyIncomePaise: null }), '2026-11-05')).toBeNull();
  });

  it('takes the savings amount and the cycle’s bills and EMIs out of the room', async () => {
    await getDb().occurrences.bulkPut([
      {
        id: 'o1',
        recurringItemId: 'i1',
        dueDate: '2026-11-20',
        expectedAmountPaise: rs(4_500),
        status: 'UPCOMING',
        ...meta,
      },
      {
        id: 'o2',
        recurringItemId: 'i2',
        dueDate: '2026-11-02',
        expectedAmountPaise: rs(1_000),
        paidAmountPaise: rs(1_200),
        status: 'PAID',
        ...meta,
      },
      {
        id: 'o3',
        recurringItemId: 'i3',
        dueDate: '2026-11-10',
        expectedAmountPaise: rs(9_999),
        status: 'SKIPPED',
        ...meta,
      },
      {
        id: 'o4',
        recurringItemId: 'i1',
        dueDate: '2026-12-20',
        expectedAmountPaise: rs(4_500),
        status: 'UPCOMING',
        ...meta,
      },
    ] as never);
    await getDb().loans.bulkPut([
      { id: 'l1', name: 'Car loan', kind: 'EMI', status: 'ACTIVE', emiPaise: rs(10_000), ...meta },
      { id: 'l2', name: 'Gold', kind: 'FLEXIBLE', status: 'ACTIVE', emiPaise: rs(7_000), ...meta },
      { id: 'l3', name: 'Old', kind: 'EMI', status: 'CLOSED', emiPaise: rs(5_000), ...meta },
    ] as never);
    const plan = (await computePlan(settings(), '2026-11-05'))!;
    expect(plan.saving).toMatchObject({ monthsLeft: 6, monthlyPaise: 1_666_667 });
    expect(plan.fixedBillsPaise).toBe(rs(4_500 + 1_200 + 10_000));
    expect(plan.status.poolPaise).toBe(rs(60_000) - 1_666_667 - rs(15_700));
  });

  it('counts everyday spending only: not bills, one-offs, ignored, other cycles or projects kept apart', async () => {
    await spend('a1111111-1111-4111-8111-111111111111', '02', rs(1_000));
    await spend('a2222222-2222-4222-8222-222222222222', '03', rs(500), { oneOff: true });
    await spend('a3333333-3333-4333-8333-333333333333', '03', rs(600), { status: 'IGNORED' });
    await spend('a4444444-4444-4444-8444-444444444444', '04', rs(700), { occurrenceId: 'o1' });
    await spend('a5555555-5555-4555-8555-555555555555', '04', rs(800), { loanId: 'l1' });
    await spend('a6666666-6666-4666-8666-666666666666', '04', rs(2_000), { projectId: APART });
    await spend('a7777777-7777-4777-8777-777777777777', '04', rs(300), { projectId: PROJECT });
    await spend('a8888888-8888-4888-8888-888888888888', '04', rs(900), { deletedAt: NOW });
    await getDb().transactions.put({
      id: 'a9999999-9999-4999-8999-999999999999',
      type: 'INCOME',
      amountPaise: rs(60_000),
      occurredAt: '2026-11-01T09:00:00+05:30',
      accountId: ACCOUNT,
      source: 'MANUAL',
      status: 'POSTED',
      tags: [],
      ...meta,
    } as never);
    await getDb().transactions.put({
      id: 'b1111111-1111-4111-8111-111111111111',
      type: 'EXPENSE',
      amountPaise: rs(5_000),
      occurredAt: '2026-10-28T12:00:00+05:30', // last cycle
      accountId: ACCOUNT,
      source: 'MANUAL',
      status: 'POSTED',
      tags: [],
      ...meta,
    } as never);
    const plan = (await computePlan(settings(), '2026-11-05'))!;
    expect(plan.status.spentPaise).toBe(rs(1_000 + 300));
  });

  it('works without a savings target and follows a salary-day cycle', async () => {
    const plan = (await computePlan(
      settings({ savingsTargetPaise: null, savingsDeadlineMonth: null, cycleStartDay: 5 }),
      '2026-11-03',
    ))!;
    expect(plan.saving).toBeNull();
    expect(plan.cycle).toMatchObject({ key: '2026-10', start: '2026-10-05', end: '2026-11-04' });
    expect(plan.status.poolPaise).toBe(rs(60_000));
  });
});
