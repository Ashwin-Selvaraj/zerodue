/**
 * Splitting shared costs on a trip, in whole paise.
 *
 * Everything here is a pure function of the recorded expenses and settlements: balances and the
 * "who pays whom" list are always worked out again from them, never stored, so editing or deleting
 * an old expense simply changes the answer. Shares are always whole paise that add up exactly to
 * the total, using the largest-remainder method with a fixed tie-break, so the same data always
 * gives the same split.
 */

import type { ProjectGroup, GroupExpense, GroupSettlement } from '../dto/projects';

/** Hands out `total` paise in proportion to `weights`, in whole paise that add up exactly. */
export function allocate(
  total: number,
  weights: { id: string; weight: number }[],
  seed: string,
): Map<string, number> {
  const out = new Map<string, number>();
  const people = weights.filter((w) => w.weight > 0).sort((a, b) => a.id.localeCompare(b.id));
  if (people.length === 0 || total <= 0) {
    for (const w of weights) out.set(w.id, 0);
    return out;
  }
  const sum = people.reduce((s, p) => s + p.weight, 0);
  const rows = people.map((p) => {
    const exact = total * p.weight;
    return { id: p.id, base: Math.floor(exact / sum), remainder: exact % sum };
  });
  const leftover = total - rows.reduce((s, r) => s + r.base, 0);

  // ties in the remainder are broken by walking the sorted people from a point chosen by the seed,
  // so the extra paisa does not always land on the same person but is the same every time
  const start = hash(seed) % rows.length;
  const rank = new Map(rows.map((r, i) => [r.id, (i - start + rows.length) % rows.length]));
  const byClaim = [...rows].sort(
    (a, b) => b.remainder - a.remainder || rank.get(a.id)! - rank.get(b.id)!,
  );
  const extra = new Set(byClaim.slice(0, leftover).map((r) => r.id));
  for (const r of rows) out.set(r.id, r.base + (extra.has(r.id) ? 1 : 0));
  for (const w of weights) if (!out.has(w.id)) out.set(w.id, 0);
  return out;
}

function hash(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h;
}

export interface OwedResult {
  /** What each person owes for this expense, in paise; empty when [problem] is set. */
  owed: Map<string, number>;
  problem?: string;
}

/** Works out each person's share of one expense, or says what is wrong with how it is split. */
export function owedFor(expense: GroupExpense): OwedResult {
  const fail = (problem: string): OwedResult => ({ owed: new Map(), problem });
  if (expense.totalPaise <= 0) return fail('Enter an amount above zero.');
  const included = expense.shares.filter((s) => s.weight > 0);
  if (included.length === 0) return fail('Choose at least one person to share the cost.');

  switch (expense.splitMode) {
    case 'EQUAL':
      return {
        owed: allocate(
          expense.totalPaise,
          included.map((s) => ({ id: s.participantId, weight: 1 })),
          expense.id,
        ),
      };
    case 'SHARES':
      return {
        owed: allocate(
          expense.totalPaise,
          included.map((s) => ({ id: s.participantId, weight: s.weight })),
          expense.id,
        ),
      };
    case 'PERCENT': {
      const total = included.reduce((s, p) => s + p.weight, 0);
      if (total !== 10_000) {
        return fail(`The percentages add up to ${total / 100}%, not 100%.`);
      }
      return {
        owed: allocate(
          expense.totalPaise,
          included.map((s) => ({ id: s.participantId, weight: s.weight })),
          expense.id,
        ),
      };
    }
    case 'EXACT': {
      const total = included.reduce((s, p) => s + p.weight, 0);
      if (total !== expense.totalPaise) {
        const diff = expense.totalPaise - total;
        return fail(
          diff > 0
            ? `${formatRupees(diff)} of the ${formatRupees(expense.totalPaise)} is not assigned to anyone.`
            : `The amounts are ${formatRupees(-diff)} more than the ${formatRupees(expense.totalPaise)} total.`,
        );
      }
      return { owed: new Map(included.map((s) => [s.participantId, s.weight])) };
    }
  }
}

/** Checks an expense against the people in the group; returns a message, or null when it is fine. */
export function checkExpense(expense: GroupExpense, participantIds: Set<string>): string | null {
  if (!expense.title.trim()) return 'Give the expense a name.';
  if (expense.payers.length === 0) return 'Say who paid.';
  const paid = expense.payers.reduce((s, p) => s + p.paidPaise, 0);
  if (expense.payers.some((p) => p.paidPaise <= 0)) return 'Every payer must have paid something.';
  if (paid !== expense.totalPaise) {
    return `The payers paid ${formatRupees(paid)}, but the expense is ${formatRupees(expense.totalPaise)}.`;
  }
  const people = [
    ...expense.payers.map((p) => p.participantId),
    ...expense.shares.map((s) => s.participantId),
  ];
  if (people.some((id) => !participantIds.has(id)))
    return 'Someone in this expense is not in the group.';
  return owedFor(expense).problem ?? null;
}

const live = (e: GroupExpense): boolean => !e.deletedAt;
const counted = (s: GroupSettlement): boolean => !s.voidedAt;

export interface BalanceRow {
  participantId: string;
  /** What they paid out of their own pocket for the group. */
  paidPaise: number;
  /** Their share of everything. */
  owedPaise: number;
  /** Net of money already settled: positive when they have paid others back. */
  settledPaise: number;
  /** Positive: the group owes them. Negative: they owe the group. */
  netPaise: number;
}

/** Everyone's position: paid, share, settled, and what is still owed or due. The nets add up to zero. */
export function balances(group: ProjectGroup): BalanceRow[] {
  const rows = new Map<string, BalanceRow>(
    group.participants.map((p) => [
      p.id,
      { participantId: p.id, paidPaise: 0, owedPaise: 0, settledPaise: 0, netPaise: 0 },
    ]),
  );
  const row = (id: string): BalanceRow => {
    let found = rows.get(id);
    if (!found) {
      found = { participantId: id, paidPaise: 0, owedPaise: 0, settledPaise: 0, netPaise: 0 };
      rows.set(id, found);
    }
    return found;
  };
  for (const expense of group.expenses.filter(live)) {
    const { owed, problem } = owedFor(expense);
    if (problem) continue; // an expense that does not add up is left out until it is fixed
    for (const payer of expense.payers) row(payer.participantId).paidPaise += payer.paidPaise;
    for (const [id, amount] of owed) row(id).owedPaise += amount;
  }
  for (const settlement of group.settlements.filter(counted)) {
    row(settlement.fromId).settledPaise += settlement.amountPaise;
    row(settlement.toId).settledPaise -= settlement.amountPaise;
  }
  for (const r of rows.values()) r.netPaise = r.paidPaise - r.owedPaise + r.settledPaise;
  return [...rows.values()];
}

export interface Transfer {
  from: string;
  to: string;
  amountPaise: number;
}

const BIGGEST_EXACT_SEARCH = 15;

/**
 * The payments that settle everyone up. Never more than one fewer than the number of people owing
 * or owed, and for groups of up to 15 the exact search finds the fewest payments by splitting
 * people into as many independent zero-sum groups as possible.
 */
export function suggestTransfers(nets: Map<string, number>): Transfer[] {
  const people = [...nets]
    .filter(([, net]) => net !== 0)
    .map(([id, net]) => ({ id, net }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.id.localeCompare(b.id));
  if (people.reduce((s, p) => s + p.net, 0) !== 0) return []; // cannot settle what does not balance

  const groups = people.length <= BIGGEST_EXACT_SEARCH ? zeroSumGroups(people) : [people];
  return groups.flatMap(settleGroup);
}

/** The largest number of independent groups that each add up to zero (the fewest payments). */
function zeroSumGroups<T extends { net: number }>(people: T[]): T[][] {
  const n = people.length;
  const full = (1 << n) - 1;
  const sum = new Int32Array(full + 1);
  const best = new Int16Array(full + 1);
  for (let mask = 1; mask <= full; mask++) {
    const low = Math.log2(mask & -mask);
    sum[mask] = sum[mask & (mask - 1)]! + people[low]!.net;
    let top = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) top = Math.max(top, best[mask ^ (1 << i)]!);
    best[mask] = top + (sum[mask] === 0 ? 1 : 0);
  }
  // walk back from everyone, noting each point where the running group adds up to zero
  const cuts: number[] = [];
  let mask = full;
  while (mask > 0) {
    if (sum[mask] === 0) cuts.push(mask);
    let next = 0;
    for (let i = 0; i < n; i++) {
      if (!(mask & (1 << i))) continue;
      const without = mask ^ (1 << i);
      if (best[without]! + (sum[mask] === 0 ? 1 : 0) === best[mask]) {
        next = without;
        break;
      }
    }
    mask = next;
  }
  cuts.reverse();
  const groups: T[][] = [];
  let seen = 0;
  for (const cut of cuts) {
    const part = cut & ~seen;
    groups.push(people.filter((_, i) => part & (1 << i)));
    seen = cut;
  }
  return groups;
}

/** Within one group: the biggest debtor pays the biggest creditor until everyone is square. */
function settleGroup(group: { id: string; net: number }[]): Transfer[] {
  const owes = group.filter((p) => p.net < 0).map((p) => ({ id: p.id, left: -p.net }));
  const owed = group.filter((p) => p.net > 0).map((p) => ({ id: p.id, left: p.net }));
  const out: Transfer[] = [];
  const largest = (list: { id: string; left: number }[]) =>
    list.reduce((a, b) => (b.left > a.left || (b.left === a.left && b.id < a.id) ? b : a));
  while (owes.some((p) => p.left > 0) && owed.some((p) => p.left > 0)) {
    const from = largest(owes);
    const to = largest(owed);
    const amountPaise = Math.min(from.left, to.left);
    out.push({ from: from.id, to: to.id, amountPaise });
    from.left -= amountPaise;
    to.left -= amountPaise;
  }
  return out;
}

/**
 * Who owes whom directly, expense by expense, with no shortcuts: useful to see where a debt came from.
 * Settlements already made are taken off.
 */
export function pairwiseDebts(group: ProjectGroup): Transfer[] {
  const owe = new Map<string, number>(); // "debtor|creditor" -> paise
  const add = (debtor: string, creditor: string, amount: number) => {
    if (debtor === creditor || amount === 0) return;
    const key = `${debtor}|${creditor}`;
    owe.set(key, (owe.get(key) ?? 0) + amount);
  };
  for (const expense of group.expenses.filter(live)) {
    const { owed, problem } = owedFor(expense);
    if (problem) continue;
    for (const [debtor, amount] of owed) {
      // a person's share is owed to the payers in proportion to what each paid
      const split = allocate(
        amount,
        expense.payers.map((p) => ({ id: p.participantId, weight: p.paidPaise })),
        `${expense.id}:${debtor}`,
      );
      for (const [creditor, part] of split) add(debtor, creditor, part);
    }
  }
  for (const s of group.settlements.filter(counted)) add(s.toId, s.fromId, s.amountPaise);

  const out: Transfer[] = [];
  for (const [key, amount] of owe) {
    const [from, to] = key.split('|') as [string, string];
    const back = owe.get(`${to}|${from}`) ?? 0;
    if (amount > back) out.push({ from, to, amountPaise: amount - back });
  }
  return out.sort((a, b) => b.amountPaise - a.amountPaise || a.from.localeCompare(b.from));
}

export interface OwnerSummary {
  paidPaise: number;
  /** The owner's real cost of the trip: their own share of everything. */
  sharePaise: number;
  netPaise: number;
}

/** The owner's side of the trip: what they paid out, what it really cost them, and where they stand. */
export function ownerSummary(group: ProjectGroup): OwnerSummary | null {
  const owner = group.participants.find((p) => p.isOwner);
  if (!owner) return null;
  const row = balances(group).find((b) => b.participantId === owner.id)!;
  return { paidPaise: row.paidPaise, sharePaise: row.owedPaise, netPaise: row.netPaise };
}

/** Whole rupees with the Indian grouping, and paise only when there are some. */
export function formatRupees(paise: number): string {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100).toString();
  const grouped =
    whole.length <= 3
      ? whole
      : `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${whole.slice(-3)}`;
  const fraction = abs % 100;
  return `${sign}₹${grouped}${fraction === 0 ? '' : `.${String(fraction).padStart(2, '0')}`}`;
}

/** A message asking someone to pay their share, ready to send. */
export function paymentRequestText(
  name: string,
  amountPaise: number,
  trip: string,
  vpa?: string | null,
): string {
  const where = vpa ? ` to ${vpa}` : '';
  return `Hi ${name}, for ${trip} please pay ${formatRupees(amountPaise)}${where}. Thanks!`;
}

/**
 * A UPI payment link for the person being paid. Only the standard fields are set (no merchant or
 * transaction reference), and it only opens a UPI app: nothing is paid until the person confirms there.
 */
export function upiLink(vpa: string, name: string, amountPaise: number, note: string): string {
  const query = [
    ['pa', vpa],
    ['pn', name],
    ['am', (amountPaise / 100).toFixed(2)],
    ['cu', 'INR'],
    ['tn', note],
  ]
    .map(([key, value]) => `${key}=${encodeURIComponent(value!)}`)
    .join('&');
  return `upi://pay?${query}`;
}

/** The whole settlement as plain text to share. */
export function summaryText(group: ProjectGroup, trip: string): string {
  const names = new Map(group.participants.map((p) => [p.id, p.name]));
  const nameOf = (id: string) => names.get(id) ?? 'Someone';
  const rows = balances(group);
  const lines = [`${trip}: who owes whom`];
  const total = group.expenses
    .filter(live)
    .filter((e) => !owedFor(e).problem)
    .reduce((s, e) => s + e.totalPaise, 0);
  lines.push(`Total spent together: ${formatRupees(total)}`);
  for (const r of rows) {
    lines.push(
      `${nameOf(r.participantId)}: paid ${formatRupees(r.paidPaise)}, share ${formatRupees(r.owedPaise)}`,
    );
  }
  const transfers = suggestTransfers(new Map(rows.map((r) => [r.participantId, r.netPaise])));
  lines.push(transfers.length === 0 ? 'Everyone is settled up.' : 'To settle up:');
  for (const t of transfers) {
    lines.push(`${nameOf(t.from)} pays ${nameOf(t.to)} ${formatRupees(t.amountPaise)}`);
  }
  return lines.join('\n');
}
