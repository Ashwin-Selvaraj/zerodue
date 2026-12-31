import {
  isoDateIST,
  type GroupExpense,
  type GroupParticipant,
  type GroupSettlement,
  type ProjectGroup,
  type TransactionDto,
} from '@zerodue/shared';
import { uuid } from './uuid';

/**
 * Changes to a trip's shared costs. Each returns a new group (or says why it cannot), so the page
 * saves the result in one step and nothing is half-changed.
 */

export function emptyGroup(ownerName = 'Me'): ProjectGroup {
  return {
    participants: [{ id: uuid(), name: ownerName.trim() || 'Me', isOwner: true }],
    expenses: [],
    settlements: [],
  };
}

export const ownerOf = (group: ProjectGroup): GroupParticipant | undefined =>
  group.participants.find((p) => p.isOwner);

export function addParticipant(
  group: ProjectGroup,
  name: string,
  vpa?: string,
): ProjectGroup | { problem: string } {
  const clean = name.trim();
  if (!clean) return { problem: 'Enter their name.' };
  if (group.participants.some((p) => p.name.toLowerCase() === clean.toLowerCase())) {
    return { problem: `There is already someone called ${clean}.` };
  }
  if (group.participants.length >= 30) return { problem: 'A trip can have up to 30 people.' };
  const person: GroupParticipant = { id: uuid(), name: clean };
  if (vpa?.trim()) person.vpa = vpa.trim();
  return { ...group, participants: [...group.participants, person] };
}

export function updateParticipant(
  group: ProjectGroup,
  id: string,
  patch: { name?: string; vpa?: string | null },
): ProjectGroup | { problem: string } {
  const name = patch.name?.trim();
  if (patch.name !== undefined && !name) return { problem: 'A name cannot be empty.' };
  if (
    name &&
    group.participants.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase())
  ) {
    return { problem: `There is already someone called ${name}.` };
  }
  return {
    ...group,
    participants: group.participants.map((p) =>
      p.id === id
        ? {
            ...p,
            ...(name ? { name } : {}),
            ...(patch.vpa !== undefined ? { vpa: patch.vpa?.trim() || null } : {}),
          }
        : p,
    ),
  };
}

/** Whether anything recorded still refers to this person. */
export function isInUse(group: ProjectGroup, id: string): boolean {
  return (
    group.expenses.some(
      (e) =>
        !e.deletedAt &&
        (e.payers.some((p) => p.participantId === id) ||
          e.shares.some((s) => s.participantId === id && s.weight > 0)),
    ) || group.settlements.some((s) => !s.voidedAt && (s.fromId === id || s.toId === id))
  );
}

export function removeParticipant(
  group: ProjectGroup,
  id: string,
): ProjectGroup | { problem: string } {
  const person = group.participants.find((p) => p.id === id);
  if (!person) return group;
  if (person.isOwner) return { problem: 'You cannot remove yourself from your own trip.' };
  if (isInUse(group, id)) {
    return { problem: `${person.name} is in expenses or payments. Delete those first.` };
  }
  return { ...group, participants: group.participants.filter((p) => p.id !== id) };
}

/** Adds an expense, or replaces it when its id is already there. */
export function saveExpense(group: ProjectGroup, expense: GroupExpense): ProjectGroup {
  const exists = group.expenses.some((e) => e.id === expense.id);
  return {
    ...group,
    expenses: exists
      ? group.expenses.map((e) => (e.id === expense.id ? expense : e))
      : [...group.expenses, expense],
  };
}

/** Deleting keeps the record (marked) so it can be audited; it stops counting immediately. */
export function deleteExpense(group: ProjectGroup, id: string, now: Date): ProjectGroup {
  return {
    ...group,
    expenses: group.expenses.map((e) => (e.id === id ? { ...e, deletedAt: now.toISOString() } : e)),
  };
}

export function addSettlement(
  group: ProjectGroup,
  input: {
    fromId: string;
    toId: string;
    amountPaise: number;
    method: GroupSettlement['method'];
    today: string;
  },
): ProjectGroup | { problem: string } {
  if (input.fromId === input.toId) return { problem: 'Choose two different people.' };
  if (!Number.isInteger(input.amountPaise) || input.amountPaise < 1) {
    return { problem: 'Enter an amount above zero.' };
  }
  const settlement: GroupSettlement = {
    id: uuid(),
    date: input.today,
    fromId: input.fromId,
    toId: input.toId,
    amountPaise: input.amountPaise,
    method: input.method,
  };
  return { ...group, settlements: [...group.settlements, settlement] };
}

/** A payment recorded by mistake is voided, never edited, so the history stays honest. */
export function voidSettlement(group: ProjectGroup, id: string, now: Date): ProjectGroup {
  return {
    ...group,
    settlements: group.settlements.map((s) =>
      s.id === id ? { ...s, voidedAt: now.toISOString() } : s,
    ),
  };
}

/** The ids of payments already turned into a shared expense. */
export function linkedTransactionIds(group: ProjectGroup): Set<string> {
  return new Set(
    group.expenses
      .filter((e) => !e.deletedAt && e.linkedTransactionId)
      .map((e) => e.linkedTransactionId!),
  );
}

/** A shared expense made from a payment you already recorded: you paid it, shared equally by everyone. */
export function expenseFromTransaction(
  group: ProjectGroup,
  txn: TransactionDto,
): GroupExpense | null {
  const owner = ownerOf(group);
  if (!owner || txn.type !== 'EXPENSE') return null;
  return {
    id: uuid(),
    date: isoDateIST(txn.occurredAt),
    title: (txn.merchant ?? txn.note ?? 'Payment').slice(0, 100),
    totalPaise: txn.amountPaise,
    payers: [{ participantId: owner.id, paidPaise: txn.amountPaise }],
    splitMode: 'EQUAL',
    shares: group.participants.map((p) => ({ participantId: p.id, weight: 1 })),
    linkedTransactionId: txn.id,
  };
}
