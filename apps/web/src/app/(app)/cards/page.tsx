'use client';

import { formatDate, formatINR, isoDateIST, type CardCycle } from '@zerodue/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ui } from '@/components/ui';
import {
  confirmStatement,
  removeStatement,
  saveCardSettings,
  useCards,
  type CardView,
} from '@/lib/cards';
import { messageFor } from '@/lib/errors';
import { Loading } from '@/components/loading';

const day = (iso: string) => formatDate(`${iso}T12:00:00+05:30`);
const monthName = (key: string) =>
  new Date(`${key}-15T12:00:00+05:30`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

function cycleNote(cycle: CardCycle): string {
  switch (cycle.dueState) {
    case 'paid':
      return 'Paid';
    case 'overdue':
      return `Overdue: was due ${day(cycle.dueDate)}`;
    case 'upcoming':
      return `Due ${day(cycle.dueDate)}`;
    default:
      return cycle.status === 'undecided'
        ? `Statement expected ${day(cycle.windowStart)} to ${day(cycle.windowEnd)}`
        : `Statement around ${day(cycle.windowStart)} to ${day(cycle.windowEnd)}, due after`;
  }
}

function Settings({ card }: { card: CardView }) {
  const { account, settings } = card;
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaved(false);
    try {
      await saveCardSettings(account, {
        windowStartDay: Number(form.get('start')),
        windowEndDay: Number(form.get('end')),
        dueDay: Number(form.get('due')),
      });
      setError(null);
      setSaved(true);
    } catch (e) {
      setError(messageFor(e, 'Could not save the card settings.'));
    }
  }

  const input = ui.input + ' w-full';
  return (
    <form onSubmit={save} className="flex flex-col gap-3" noValidate>
      <p className={ui.muted}>
        Banks do not generate the statement on the same day every month, so give the range of days
        it usually falls in. Day numbers, 1 to 31.
      </p>
      <div className="grid grid-cols-3 gap-2">
        <label className={ui.label}>
          Window starts
          <input
            name="start"
            inputMode="numeric"
            defaultValue={settings?.windowStartDay ?? ''}
            placeholder="20"
            className={input}
          />
        </label>
        <label className={ui.label}>
          Window ends
          <input
            name="end"
            inputMode="numeric"
            defaultValue={settings?.windowEndDay ?? ''}
            placeholder="24"
            className={input}
          />
        </label>
        <label className={ui.label}>
          Bill due day
          <input
            name="due"
            inputMode="numeric"
            defaultValue={settings?.dueDay ?? ''}
            placeholder="5"
            className={input}
          />
        </label>
      </div>
      <button type="submit" className={ui.secondary}>
        Save
      </button>
      {saved && (
        <p role="status" className={ui.muted}>
          Saved.
        </p>
      )}
      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
    </form>
  );
}

function Question({ card, today }: { card: CardView; today: string }) {
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState(false);
  if (!card.question || skipped) return null;

  async function confirm() {
    try {
      await confirmStatement(card.account, date, today);
      setError(null);
    } catch (e) {
      setError(messageFor(e, 'Could not save the statement date.'));
    }
  }

  return (
    <section
      aria-label={`Statement question for ${card.account.name}`}
      className={ui.card + ' flex flex-col gap-3 border-teal-700'}
    >
      <h3 className="font-medium">Has the {monthName(card.question)} statement been generated?</h3>
      <p className={ui.muted}>
        Until you say so, spending in these days stays on this bill. Once it is generated, spending
        after that date goes to the next bill.
      </p>
      <label className={ui.label}>
        Statement date
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          className={ui.input}
        />
      </label>
      <div className="flex gap-2">
        <button type="button" className={ui.primary + ' flex-1'} onClick={confirm}>
          Yes, generated
        </button>
        <button type="button" className={ui.secondary + ' flex-1'} onClick={() => setSkipped(true)}>
          Not yet
        </button>
      </div>
      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
    </section>
  );
}

function Card({ card, today }: { card: CardView; today: string }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { account, settings, cycles } = card;
  const confirmed = [...(account.statementDates ?? [])].sort().reverse().slice(0, 6);
  const owed = cycles.reduce((sum, c) => sum + (c.status === 'billed' ? c.remainingPaise : 0), 0);

  async function undo(date: string) {
    try {
      await removeStatement(account, date);
      setError(null);
    } catch (e) {
      setError(messageFor(e, 'Could not remove that date.'));
    }
  }

  return (
    <section aria-label={account.name} className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-medium">
          {account.name}
          {account.last4 ? ` ····${account.last4}` : ''}
        </h2>
        {settings && (
          <button
            type="button"
            className={ui.link + ' min-h-11'}
            onClick={() => setEditing((e) => !e)}
          >
            {editing ? 'Close' : 'Settings'}
          </button>
        )}
      </div>

      {(!settings || editing) && (
        <div className={ui.card}>
          <Settings card={card} />
        </div>
      )}

      {settings && (
        <>
          <Question card={card} today={today} />

          <p className={ui.muted}>
            Billed and not yet paid: <strong>{formatINR(owed)}</strong>
          </p>

          {cycles.length === 0 ? (
            <p className={ui.muted}>No card spending yet.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {[...cycles].reverse().map((cycle) => (
                <li
                  key={cycle.key}
                  className="flex min-h-16 items-center justify-between gap-3 px-4 py-2"
                >
                  <span>
                    <span className="block font-medium">
                      {monthName(cycle.key)} bill
                      {cycle.statementDate ? ` · statement ${day(cycle.statementDate)}` : ''}
                    </span>
                    <span
                      className={
                        cycle.dueState === 'overdue'
                          ? 'text-sm text-red-700 dark:text-red-300'
                          : ui.muted
                      }
                    >
                      {cycleNote(cycle)}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="block font-medium">{formatINR(cycle.spendPaise)}</span>
                    {cycle.paidPaise > 0 && cycle.remainingPaise > 0 && (
                      <span className={ui.muted}>{formatINR(cycle.remainingPaise)} left</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {confirmed.length > 0 && (
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm underline">
                Statement dates you confirmed
              </summary>
              <ul className="flex flex-col">
                {confirmed.map((date) => (
                  <li key={date} className="flex min-h-11 items-center justify-between text-sm">
                    {day(date)}
                    <button
                      type="button"
                      className="min-h-11 px-3 underline"
                      onClick={() => undo(date)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              {error && (
                <p role="alert" className={ui.error}>
                  {error}
                </p>
              )}
            </details>
          )}
        </>
      )}
    </section>
  );
}

export default function CardsPage() {
  const cards = useCards();
  const today = isoDateIST(new Date());

  return (
    <main className={ui.page}>
      <header className="flex items-center justify-between">
        <h1 className={ui.title}>Credit cards</h1>
        <Link href="/more" className={ui.link + ' min-h-12'}>
          Back
        </Link>
      </header>
      <p className={ui.muted}>
        Each purchase is placed on the bill it will appear on, so you can see which bill, and which
        month&apos;s money, each swipe belongs to. Payments you record as a transfer to the card are
        applied to the oldest bill first.
      </p>
      {cards === undefined ? (
        <Loading />
      ) : cards.length === 0 ? (
        <p className={ui.card}>
          You have no credit card yet. Add an account of type <strong>Credit card</strong> under{' '}
          <Link href="/more" className={ui.link}>
            More
          </Link>
          , then set its statement window here.
        </p>
      ) : (
        cards.map((card) => <Card key={card.account.id} card={card} today={today} />)
      )}
    </main>
  );
}
