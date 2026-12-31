'use client';

import {
  checkExpense,
  formatRupees,
  isoDateIST,
  owedFor,
  type GroupExpense,
  type GroupParticipant,
} from '@zerodue/shared';
import { useMemo, useState } from 'react';
import { typedToPaise } from '@/lib/amount';
import { uuid } from '@/lib/uuid';
import { ui } from './ui';

type Mode = GroupExpense['splitMode'];

const MODES: [Mode, string, string][] = [
  ['EQUAL', 'Equally', 'Everyone ticked pays the same.'],
  ['SHARES', 'By shares', 'For example a couple is 2 shares and a child 1.'],
  ['PERCENT', 'By percentage', 'Must add up to 100%.'],
  ['EXACT', 'Exact amounts', 'Type what each person owes.'],
];

const clean = (text: string): string => text.replace(/[,₹\s]/g, '');

/** The weight typed for one person, turned into what is stored for the chosen way of splitting. */
function weightOf(mode: Mode, typed: string): number {
  if (mode === 'EQUAL') return 1;
  if (mode === 'SHARES') return Math.max(1, Math.floor(Number(clean(typed)) || 1));
  if (mode === 'PERCENT') return Math.round((Number(clean(typed)) || 0) * 100);
  return typedToPaise(clean(typed));
}

function typedFrom(mode: Mode, weight: number): string {
  if (mode === 'SHARES') return String(weight);
  if (mode === 'PERCENT') return String(weight / 100);
  if (mode === 'EXACT') return String(weight / 100);
  return '';
}

/** Add or change one shared expense, with a live preview of what each person owes. */
export function GroupExpenseForm({
  participants,
  initial,
  ownerId,
  onSave,
  onCancel,
}: {
  participants: GroupParticipant[];
  initial?: GroupExpense | null;
  ownerId: string;
  onSave: (expense: GroupExpense) => void | Promise<void>;
  onCancel?: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(initial?.date ?? isoDateIST(new Date()));
  const [total, setTotal] = useState(initial ? String(initial.totalPaise / 100) : '');
  const [several, setSeveral] = useState((initial?.payers.length ?? 1) > 1);
  const [payerId, setPayerId] = useState(initial?.payers[0]?.participantId ?? ownerId);
  const [paid, setPaid] = useState<Record<string, string>>(
    Object.fromEntries(
      (initial?.payers ?? []).map((p) => [p.participantId, String(p.paidPaise / 100)]),
    ),
  );
  const [mode, setMode] = useState<Mode>(initial?.splitMode ?? 'EQUAL');
  const [included, setIncluded] = useState<Record<string, boolean>>(
    Object.fromEntries(
      participants.map((p) => [
        p.id,
        initial ? (initial.shares.find((s) => s.participantId === p.id)?.weight ?? 0) > 0 : true,
      ]),
    ),
  );
  const [typed, setTyped] = useState<Record<string, string>>(
    Object.fromEntries(
      (initial?.shares ?? []).map((s) => [
        s.participantId,
        typedFrom(initial!.splitMode, s.weight),
      ]),
    ),
  );
  const [error, setError] = useState<string | null>(null);

  const id = useMemo(() => initial?.id ?? uuid(), [initial?.id]);

  const draft: GroupExpense = {
    id,
    date,
    title,
    totalPaise: typedToPaise(clean(total)),
    payers: several
      ? participants
          .map((p) => ({ participantId: p.id, paidPaise: typedToPaise(clean(paid[p.id] ?? '')) }))
          .filter((p) => p.paidPaise > 0)
      : [{ participantId: payerId, paidPaise: typedToPaise(clean(total)) }],
    splitMode: mode,
    shares: participants
      .filter((p) => included[p.id])
      .map((p) => ({ participantId: p.id, weight: weightOf(mode, typed[p.id] ?? '') })),
    linkedTransactionId: initial?.linkedTransactionId ?? null,
    note: initial?.note ?? null,
  };
  const problem =
    draft.totalPaise > 0 ? checkExpense(draft, new Set(participants.map((p) => p.id))) : null;
  const preview = problem === null && draft.totalPaise > 0 ? owedFor(draft).owed : null;

  async function save() {
    if (draft.totalPaise <= 0) return setError('Enter the amount.');
    const message = checkExpense(draft, new Set(participants.map((p) => p.id)));
    if (message) return setError(message);
    setError(null);
    await onSave({ ...draft, title: title.trim() });
  }

  return (
    <div className="flex flex-col gap-3">
      <label className={ui.label}>
        What was it for?
        <input
          className={ui.input}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Dinner"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={ui.label}>
          Amount (₹)
          <input
            className={ui.input}
            inputMode="decimal"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
            placeholder="0"
          />
        </label>
        <label className={ui.label}>
          Date
          <input
            className={ui.input}
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm">Who paid?</legend>
        {!several ? (
          <select
            className={ui.input}
            aria-label="Paid by"
            value={payerId}
            onChange={(e) => setPayerId(e.target.value)}
          >
            {participants.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.isOwner ? ' (you)' : ''}
              </option>
            ))}
          </select>
        ) : (
          participants.map((p) => (
            <label key={p.id} className="flex items-center justify-between gap-3 text-sm">
              {p.name}
              <input
                aria-label={`${p.name} paid`}
                className={ui.input + ' w-32 text-right'}
                inputMode="decimal"
                value={paid[p.id] ?? ''}
                onChange={(e) => setPaid({ ...paid, [p.id]: e.target.value })}
                placeholder="0"
              />
            </label>
          ))
        )}
        <button
          type="button"
          className={ui.link + ' min-h-11 self-start'}
          onClick={() => setSeveral(!several)}
        >
          {several ? 'One person paid' : 'Several people paid'}
        </button>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm">How is it split?</legend>
        <div role="group" aria-label="Split" className="flex flex-wrap gap-2">
          {MODES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              className={`${ui.chip} ${mode === value ? ui.chipOn : ui.chipOff}`}
              onClick={() => setMode(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className={ui.muted}>{MODES.find(([value]) => value === mode)![2]}</p>
        {participants.map((p) => (
          <div key={p.id} className="flex min-h-11 items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={Boolean(included[p.id])}
                onChange={(e) => setIncluded({ ...included, [p.id]: e.target.checked })}
              />
              {p.name}
            </label>
            {included[p.id] && mode !== 'EQUAL' && (
              <input
                aria-label={`${p.name} ${mode === 'SHARES' ? 'shares' : mode === 'PERCENT' ? 'percent' : 'amount'}`}
                className={ui.input + ' w-28 text-right'}
                inputMode="decimal"
                value={typed[p.id] ?? ''}
                onChange={(e) => setTyped({ ...typed, [p.id]: e.target.value })}
                placeholder={mode === 'SHARES' ? '1' : mode === 'PERCENT' ? '%' : '₹'}
              />
            )}
            {preview?.has(p.id) && (
              <span className="text-sm tabular-nums" aria-label={`${p.name} owes`}>
                {formatRupees(preview.get(p.id)!)}
              </span>
            )}
          </div>
        ))}
      </fieldset>

      {problem && (
        <p role="status" className={ui.muted}>
          {problem}
        </p>
      )}
      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className={ui.primary + ' flex-1'} onClick={() => void save()}>
          {initial ? 'Save changes' : 'Add expense'}
        </button>
        {onCancel && (
          <button type="button" className={ui.secondary} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
