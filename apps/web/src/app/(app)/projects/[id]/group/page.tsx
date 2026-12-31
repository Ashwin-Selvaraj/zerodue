'use client';

import {
  balances,
  formatRupees,
  ownerSummary,
  pairwiseDebts,
  paymentRequestText,
  suggestTransfers,
  summaryText,
  upiLink,
  type GroupExpense,
  type ProjectGroup,
  type Transfer,
} from '@zerodue/shared';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { GroupExpenseForm } from '@/components/group-expense-form';
import { ui } from '@/components/ui';
import { typedToPaise } from '@/lib/amount';
import { copyText } from '@/lib/clipboard';
import { messageFor } from '@/lib/errors';
import {
  addParticipant,
  addSettlement,
  deleteExpense,
  emptyGroup,
  expenseFromTransaction,
  linkedTransactionIds,
  ownerOf,
  removeParticipant,
  saveExpense,
  updateParticipant,
  voidSettlement,
} from '@/lib/group';
import { updateProject, useProject, useProjectView } from '@/lib/projects';
import { Loading } from '@/components/loading';

const isProblem = (r: ProjectGroup | { problem: string }): r is { problem: string } =>
  'problem' in r;
const day = (iso: string) =>
  new Date(`${iso}T12:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const project = useProject(id);
  const view = useProjectView(project);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<GroupExpense | null>(null);
  const [detailed, setDetailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);

  if (project === undefined) {
    return (
      <main className={ui.page}>
        <Loading />
      </main>
    );
  }
  if (project === null) {
    return (
      <main className={ui.page}>
        <p className={ui.card}>This project no longer exists.</p>
        <Link href="/projects" className={ui.link}>
          All projects
        </Link>
      </main>
    );
  }

  const group = project.group ?? null;

  async function save(next: ProjectGroup | { problem: string }): Promise<boolean> {
    if (isProblem(next)) {
      setError(next.problem);
      return false;
    }
    try {
      await updateProject(project!.id, { group: next });
      setError(null);
      return true;
    } catch (e) {
      setError(messageFor(e, 'Could not save the trip.'));
      return false;
    }
  }

  async function share(key: string, text: string) {
    if (await copyText(text)) {
      setCopied(key);
      setShown(null);
    } else {
      setShown(text); // the browser would not copy: show it so it can be copied by hand
    }
  }

  const header = (
    <header className="flex items-center justify-between">
      <h1 className={ui.title}>{project.name}: split costs</h1>
      <Link href={`/projects/${project.id}`} className={ui.link + ' min-h-12'}>
        Back
      </Link>
    </header>
  );

  if (!group) {
    return (
      <main className={ui.page}>
        {header}
        <p className={ui.muted}>
          Record what each person on the trip paid, split it equally, by shares, by percentage or by
          exact amounts, and see at the end who owes whom. Only you need the app: the others are
          just names.
        </p>
        <button type="button" className={ui.primary} onClick={() => void save(emptyGroup('Me'))}>
          Start splitting costs
        </button>
        {error && (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        )}
      </main>
    );
  }

  const owner = ownerOf(group)!;
  const names = new Map(group.participants.map((p) => [p.id, p.name]));
  const nameOf = (pid: string) => names.get(pid) ?? 'Someone';
  const rows = balances(group);
  const nets = new Map(rows.map((r) => [r.participantId, r.netPaise]));
  const transfers: Transfer[] = detailed ? pairwiseDebts(group) : suggestTransfers(nets);
  const mine = ownerSummary(group);
  const live = group.expenses.filter((e) => !e.deletedAt);
  const linked = linkedTransactionIds(group);
  const splittable = (view?.transactions ?? []).filter(
    (t) => t.type === 'EXPENSE' && !linked.has(t.id),
  );

  async function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await save(
        addParticipant(group!, String(data.get('name') ?? ''), String(data.get('vpa') ?? '')),
      )
    ) {
      form.reset();
    }
  }

  async function markSettled(t: Transfer, amountText: string) {
    const amountPaise = typedToPaise(amountText.replace(/[,₹\s]/g, ''));
    await save(
      addSettlement(group!, {
        fromId: t.from,
        toId: t.to,
        amountPaise,
        method: 'UPI',
        today: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      }),
    );
  }

  return (
    <main className={ui.page}>
      {header}

      {mine && (
        <section aria-label="Your side" className={ui.card + ' flex flex-col gap-1'}>
          <p className={ui.muted}>What this trip really cost you</p>
          <p className="font-serif text-3xl font-semibold tabular-nums">
            {formatRupees(mine.sharePaise)}
          </p>
          <p className="text-sm">
            You paid {formatRupees(mine.paidPaise)} out of your pocket.{' '}
            {mine.netPaise > 0
              ? `Others owe you ${formatRupees(mine.netPaise)}.`
              : mine.netPaise < 0
                ? `You owe ${formatRupees(-mine.netPaise)}.`
                : 'You are all square.'}
          </p>
        </section>
      )}

      <section aria-label="People" className="flex flex-col gap-2">
        <h2 className="font-medium">People</h2>
        <ul className="flex flex-col">
          {group.participants.map((p) => (
            <li
              key={p.id}
              className="flex min-h-14 items-center justify-between gap-2 border-t border-slate-200 text-sm dark:border-slate-800"
            >
              <span>
                <span className="block font-medium">
                  {p.name}
                  {p.isOwner ? ' (you)' : ''}
                </span>
                <input
                  aria-label={`${p.name} UPI id`}
                  defaultValue={p.vpa ?? ''}
                  placeholder="UPI id (optional)"
                  className="w-48 border-b border-slate-300 bg-transparent py-1 text-xs dark:border-slate-700"
                  onBlur={(e) => {
                    if ((e.target.value.trim() || null) !== (p.vpa ?? null)) {
                      void save(updateParticipant(group, p.id, { vpa: e.target.value }));
                    }
                  }}
                />
              </span>
              {!p.isOwner && (
                <button
                  type="button"
                  className="min-h-11 px-3 underline"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => void save(removeParticipant(group, p.id))}
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        <form
          onSubmit={addPerson}
          className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
          noValidate
        >
          <label className={ui.label}>
            Add a person
            <input name="name" className={ui.input} placeholder="Ravi" />
          </label>
          <label className={ui.label}>
            UPI id (optional)
            <input name="vpa" className={ui.input} placeholder="ravi@okbank" />
          </label>
          <button type="submit" className={ui.secondary}>
            Add
          </button>
        </form>
        <p className={ui.muted}>
          UPI ids stay on your account. They are only used to put in a payment request you send.
        </p>
      </section>

      <section aria-label="Expenses" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Shared expenses</h2>
          {!adding && !editing && (
            <button type="button" className={ui.primary} onClick={() => setAdding(true)}>
              Add expense
            </button>
          )}
        </div>
        {(adding || editing) && (
          <div className={ui.card}>
            <GroupExpenseForm
              key={editing?.id ?? 'new'}
              participants={group.participants}
              ownerId={owner.id}
              initial={editing}
              onCancel={() => {
                setAdding(false);
                setEditing(null);
              }}
              onSave={async (expense) => {
                if (await save(saveExpense(group, expense))) {
                  setAdding(false);
                  setEditing(null);
                }
              }}
            />
          </div>
        )}
        {live.length === 0 && !adding ? (
          <p className={ui.muted}>No shared expenses yet.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {[...live]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((e) => (
                <li
                  key={e.id}
                  className="flex min-h-16 items-center justify-between gap-3 px-4 py-2"
                >
                  <span>
                    <span className="block font-medium">{e.title}</span>
                    <span className={ui.muted}>
                      {day(e.date)} · paid by{' '}
                      {e.payers.map((p) => nameOf(p.participantId)).join(', ')}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="block tabular-nums">{formatRupees(e.totalPaise)}</span>
                    <span className="flex gap-3 text-sm">
                      <button
                        type="button"
                        className="min-h-11 underline"
                        onClick={() => setEditing(e)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="min-h-11 underline"
                        aria-label={`Delete ${e.title}`}
                        onClick={() =>
                          window.confirm(`Delete "${e.title}"?`) &&
                          void save(deleteExpense(group, e.id, new Date()))
                        }
                      >
                        Delete
                      </button>
                    </span>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      {splittable.length > 0 && (
        <section aria-label="From your payments" className="flex flex-col gap-2">
          <h2 className="font-medium">From your payments</h2>
          <p className={ui.muted}>
            Payments already tagged to this project that you paid for everyone. Add them to the
            split.
          </p>
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {splittable.map((t) => (
              <li key={t.id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                <span>
                  <span className="block font-medium">{t.merchant ?? t.note ?? 'Payment'}</span>
                  <span className={ui.muted}>{formatRupees(t.amountPaise)}</span>
                </span>
                <button
                  type="button"
                  className={ui.secondary}
                  onClick={() => {
                    const expense = expenseFromTransaction(group, t);
                    if (expense) setEditing(expense);
                  }}
                >
                  Split this
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Balances" className="flex flex-col gap-2">
        <h2 className="font-medium">Where everyone stands</h2>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left">
              <th className="py-1 font-medium">Person</th>
              <th className="text-right font-medium">Paid</th>
              <th className="text-right font-medium">Share</th>
              <th className="text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.participantId} className="border-t border-slate-200 dark:border-slate-800">
                <td className="py-2">{nameOf(r.participantId)}</td>
                <td className="text-right">{formatRupees(r.paidPaise)}</td>
                <td className="text-right">{formatRupees(r.owedPaise)}</td>
                <td
                  className={
                    'text-right font-medium ' +
                    (r.netPaise < 0
                      ? 'text-red-700 dark:text-red-300'
                      : r.netPaise > 0
                        ? 'text-teal-700 dark:text-teal-400'
                        : '')
                  }
                >
                  {r.netPaise > 0 ? '+' : ''}
                  {formatRupees(r.netPaise)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={ui.muted}>A positive balance is money the group owes that person.</p>
      </section>

      <section aria-label="Settle up" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">Settle up</h2>
          <button
            type="button"
            className={ui.link + ' min-h-11'}
            onClick={() => setDetailed(!detailed)}
          >
            {detailed ? 'Show fewest payments' : 'Show who owes whom, expense by expense'}
          </button>
        </div>
        {transfers.length === 0 ? (
          <p role="status" className={ui.card}>
            Everyone is settled up.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {transfers.map((t) => {
              const payee = group.participants.find((p) => p.id === t.to)!;
              const key = `${t.from}-${t.to}`;
              const ownerPays = t.from === owner.id;
              const text = paymentRequestText(
                nameOf(t.from),
                t.amountPaise,
                project.name,
                payee.vpa,
              );
              return (
                <li key={key} className={ui.card + ' flex flex-col gap-2'}>
                  <p className="font-medium">
                    {nameOf(t.from)} pays {nameOf(t.to)}{' '}
                    <span className="tabular-nums">{formatRupees(t.amountPaise)}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!ownerPays && (
                      <button
                        type="button"
                        className={ui.secondary}
                        onClick={() => void share(key, text)}
                      >
                        {copied === key ? 'Copied' : 'Copy message'}
                      </button>
                    )}
                    {ownerPays && payee.vpa && (
                      <a
                        className={ui.secondary + ' flex items-center'}
                        href={upiLink(
                          payee.vpa,
                          payee.name,
                          t.amountPaise,
                          `${project.name} share`,
                        )}
                      >
                        Open in a UPI app
                      </a>
                    )}
                    {ownerPays && !payee.vpa && (
                      <span className={ui.muted}>
                        Add {payee.name}&apos;s UPI id above to get a pay link.
                      </span>
                    )}
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const amount = new FormData(e.currentTarget).get('amount');
                        void markSettled(t, String(amount ?? ''));
                      }}
                    >
                      <input
                        name="amount"
                        aria-label={`Amount settled by ${nameOf(t.from)}`}
                        inputMode="decimal"
                        defaultValue={String(t.amountPaise / 100)}
                        className={ui.input + ' w-28'}
                      />
                      <button type="submit" className={ui.primary}>
                        Mark settled
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className={ui.muted}>
          ZeroDue never moves money. The UPI link only opens your UPI app, and you confirm the
          payment there. Mark it settled once it has been paid; a smaller amount counts as a part
          payment.
        </p>
        <button
          type="button"
          className={ui.secondary}
          onClick={() => void share('summary', summaryText(group, project.name))}
        >
          {copied === 'summary' ? 'Copied' : 'Copy a summary to share'}
        </button>
        {shown && (
          <textarea
            readOnly
            aria-label="Text to copy"
            className={ui.input + ' h-40 py-3'}
            value={shown}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </section>

      {group.settlements.some((s) => !s.voidedAt) && (
        <section aria-label="Payments made" className="flex flex-col gap-2">
          <h2 className="font-medium">Payments made</h2>
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {group.settlements
              .filter((s) => !s.voidedAt)
              .map((s) => (
                <li
                  key={s.id}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <span>
                    {nameOf(s.fromId)} paid {nameOf(s.toId)} {formatRupees(s.amountPaise)}
                    <span className={ui.muted + ' block'}>{day(s.date)}</span>
                  </span>
                  <button
                    type="button"
                    className="min-h-11 underline"
                    onClick={() => void save(voidSettlement(group, s.id, new Date()))}
                  >
                    Undo
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
    </main>
  );
}
