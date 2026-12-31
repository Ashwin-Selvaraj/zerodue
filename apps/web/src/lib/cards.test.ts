import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  cardSettingsOf,
  checkCardSettings,
  confirmStatement,
  loadCardView,
  removeStatement,
  saveCardSettings,
} from './cards';
import { getDb, resetDbForTests } from './db';
import { resetDeviceIdCacheForTests } from './device';

let n = 0;
const CARD = '55555555-5555-4555-8555-555555555555';
const BANK = '66666666-6666-4666-8666-666666666666';
const NOW = '2027-01-10T10:00:00.000Z';
const meta = {
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  editedAt: NOW,
  deletedAt: null,
  lastDeviceId: null,
};

const account = async () => (await getDb().accounts.get(CARD))!;

async function purchase(id: string, date: string, amountPaise: number) {
  await getDb().transactions.put({
    id,
    type: 'EXPENSE',
    amountPaise,
    occurredAt: `${date}T10:00:00+05:30`,
    accountId: CARD,
    source: 'MANUAL',
    status: 'POSTED',
    tags: [],
    ...meta,
  } as never);
}

beforeEach(async () => {
  resetDbForTests(`cards-${++n}`);
  resetDeviceIdCacheForTests();
  await getDb().accounts.bulkPut([
    { id: CARD, name: 'Visa', type: 'CREDIT_CARD', balancePaise: 0, archived: false, ...meta },
    { id: BANK, name: 'Bank', type: 'BANK', balancePaise: 0, archived: false, ...meta },
  ] as never);
});

describe('card settings', () => {
  it('are missing until the window and due day are all set', async () => {
    expect(cardSettingsOf(await account())).toBeNull();
    await saveCardSettings(await account(), { windowStartDay: 20, windowEndDay: 24, dueDay: 5 });
    expect(cardSettingsOf(await account())).toEqual({
      windowStartDay: 20,
      windowEndDay: 24,
      dueDay: 5,
      statementDates: [],
    });
  });

  it('refuse days that make no sense', async () => {
    expect(checkCardSettings({ windowStartDay: 0, windowEndDay: 24, dueDay: 5 })).toMatch(
      /1 to 31/,
    );
    expect(checkCardSettings({ windowStartDay: 20, windowEndDay: 32, dueDay: 5 })).toMatch(
      /1 to 31/,
    );
    expect(checkCardSettings({ windowStartDay: 24, windowEndDay: 20, dueDay: 5 })).toMatch(
      /before/,
    );
    expect(checkCardSettings({ windowStartDay: 20, windowEndDay: 24, dueDay: 5 })).toBeNull();
    await expect(
      saveCardSettings(await account(), { windowStartDay: 24, windowEndDay: 20, dueDay: 5 }),
    ).rejects.toThrow(/before/);
  });
});

describe('card view', () => {
  beforeEach(async () => {
    await saveCardSettings(await account(), { windowStartDay: 20, windowEndDay: 24, dueDay: 5 });
    await purchase('a1111111-1111-4111-8111-111111111111', '2027-01-05', 100_000);
    await purchase('a2222222-2222-4222-8222-222222222222', '2027-01-23', 20_000);
    await purchase('a3333333-3333-4333-8333-333333333333', '2027-01-28', 30_000);
  });

  it('asks about the statement inside the window and moves later spending after confirming', async () => {
    const asked = await loadCardView(await account(), '2027-01-23');
    expect(asked.question).toBe('2027-01');
    expect(asked.cycles.map((c) => [c.key, c.spendPaise])).toEqual([
      ['2027-01', 120_000],
      ['2027-02', 30_000],
    ]);

    await confirmStatement(await account(), '2027-01-21', '2027-01-23');
    const settled = await loadCardView(await account(), '2027-01-29');
    expect(settled.question).toBeNull();
    expect(settled.cycles.map((c) => [c.key, c.spendPaise])).toEqual([
      ['2027-01', 100_000],
      ['2027-02', 50_000],
    ]);
    expect(settled.cycles[0]).toMatchObject({ statementDate: '2027-01-21', dueDate: '2027-02-05' });
  });

  it('counts a transfer into the card as a payment and ignores other cards and ignored spending', async () => {
    await confirmStatement(await account(), '2027-01-21', '2027-01-23');
    await getDb().transactions.put({
      id: 'b1111111-1111-4111-8111-111111111111',
      type: 'TRANSFER',
      amountPaise: 100_000,
      occurredAt: '2027-02-02T10:00:00+05:30',
      accountId: BANK,
      toAccountId: CARD,
      source: 'MANUAL',
      status: 'POSTED',
      tags: [],
      ...meta,
    } as never);
    await getDb().transactions.put({
      id: 'b2222222-2222-4222-8222-222222222222',
      type: 'EXPENSE',
      amountPaise: 999_999,
      occurredAt: '2027-01-06T10:00:00+05:30',
      accountId: BANK,
      source: 'MANUAL',
      status: 'POSTED',
      tags: [],
      ...meta,
    } as never);
    const view = await loadCardView(await account(), '2027-02-03');
    expect(view.cycles[0]).toMatchObject({
      spendPaise: 100_000,
      paidPaise: 100_000,
      dueState: 'paid',
    });
  });

  it('has no cycles until the card is set up, and refuses future or malformed statement dates', async () => {
    const bare = { ...(await account()), statementWindowStartDay: null };
    expect((await loadCardView(bare, '2027-01-23')).cycles).toEqual([]);
    await expect(confirmStatement(await account(), '2027-02-01', '2027-01-23')).rejects.toThrow(
      /future/,
    );
    await expect(confirmStatement(await account(), 'soon', '2027-01-23')).rejects.toThrow(/Choose/);
  });

  it('can take a confirmed statement date back', async () => {
    await confirmStatement(await account(), '2027-01-21', '2027-01-23');
    await removeStatement(await account(), '2027-01-21');
    expect((await account()).statementDates).toEqual([]);
  });
});
