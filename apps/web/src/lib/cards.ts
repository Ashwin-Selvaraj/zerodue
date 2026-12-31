'use client';

import {
  cardCycles,
  isoDateIST,
  statementQuestion,
  withStatementDate,
  type AccountDto,
  type CardCycle,
  type CardSettings,
} from '@zerodue/shared';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb } from './db';
import { saveRecord } from './repo';

export interface CardView {
  account: AccountDto;
  /** Null until the person has said when statements usually come. */
  settings: CardSettings | null;
  cycles: CardCycle[];
  /** The statement month to ask about today (`YYYY-MM`), or null. */
  question: string | null;
}

/** The card's billing settings, or null when the window and due day are not set. */
export function cardSettingsOf(account: AccountDto): CardSettings | null {
  const {
    statementWindowStartDay: start,
    statementWindowEndDay: end,
    paymentDueDay: due,
  } = account;
  if (!start || !end || !due) return null;
  return {
    windowStartDay: start,
    windowEndDay: end,
    dueDay: due,
    statementDates: account.statementDates ?? [],
  };
}

/** Builds one card's view from its settings, purchases and payments. */
export async function loadCardView(account: AccountDto, today: string): Promise<CardView> {
  const settings = cardSettingsOf(account);
  if (!settings) return { account, settings, cycles: [], question: null };

  const db = getDb();
  const purchases = (await db.transactions.where('accountId').equals(account.id).toArray())
    .filter((t) => t.type === 'EXPENSE' && t.status !== 'IGNORED')
    .map((t) => ({ date: isoDateIST(t.occurredAt), amountPaise: t.amountPaise }));
  const payments = (await db.transactions.filter((t) => t.toAccountId === account.id).toArray())
    .filter((t) => t.type === 'TRANSFER')
    .map((t) => ({ date: isoDateIST(t.occurredAt), amountPaise: t.amountPaise }));

  return {
    account,
    settings,
    cycles: cardCycles(settings, purchases, payments, today),
    question: statementQuestion(settings, today),
  };
}

/** Every active credit card with its cycles, updating live as transactions change. */
export function useCards(): CardView[] | undefined {
  return useLiveQuery(async () => {
    const today = isoDateIST(new Date());
    const cards = (await getDb().accounts.toArray()).filter(
      (a) => a.type === 'CREDIT_CARD' && !a.archived && !a.deletedAt,
    );
    return Promise.all(cards.map((card) => loadCardView(card, today)));
  }, []);
}

export interface CardSettingsInput {
  windowStartDay: number;
  windowEndDay: number;
  dueDay: number;
}

/** Returns a message when the days do not make sense, else null. */
export function checkCardSettings(input: CardSettingsInput): string | null {
  const days = [input.windowStartDay, input.windowEndDay, input.dueDay];
  if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 31)) {
    return 'Use day numbers from 1 to 31.';
  }
  if (input.windowEndDay < input.windowStartDay) {
    return 'The last day of the statement window cannot be before the first.';
  }
  return null;
}

export async function saveCardSettings(account: AccountDto, input: CardSettingsInput) {
  const problem = checkCardSettings(input);
  if (problem) throw new Error(problem);
  await saveRecord('account', {
    id: account.id,
    statementWindowStartDay: input.windowStartDay,
    statementWindowEndDay: input.windowEndDay,
    paymentDueDay: input.dueDay,
  });
}

/** Records the real statement date the bank used, so later purchases land on the next bill. */
export async function confirmStatement(account: AccountDto, date: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Choose the statement date.');
  if (date > today) throw new Error('The statement date cannot be in the future.');
  await saveRecord('account', {
    id: account.id,
    statementDates: withStatementDate(account.statementDates ?? [], date),
  });
}

/** Takes a statement date back, for one confirmed by mistake. */
export async function removeStatement(account: AccountDto, date: string) {
  await saveRecord('account', {
    id: account.id,
    statementDates: (account.statementDates ?? []).filter((d) => d !== date),
  });
}
