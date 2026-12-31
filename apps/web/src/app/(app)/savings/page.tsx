'use client';

import { alertText, formatINR, type AlertSensitivity } from '@zerodue/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { ui } from '@/components/ui';
import { typedToPaise } from '@/lib/amount';
import { messageFor } from '@/lib/errors';
import { saveSettings, useSavingsPlan, useSavingsSettings, type PlanView } from '@/lib/savings';
import { Loading } from '@/components/loading';
import { Spinner } from '@/components/loading';

const SENSITIVITY: [AlertSensitivity, string, string][] = [
  ['OFF', 'Off', 'No warnings. You can still see the numbers here.'],
  ['RELAXED', 'Relaxed', 'Warns at 85% and 95% of your spending room.'],
  [
    'BALANCED',
    'Balanced',
    'Warns at 75% and 90%, and early if you are spending faster than planned.',
  ],
  ['EARLY', 'Early', 'Warns at 60% and 80%, and as soon as your pace points past the room.'],
];

const plain = (paise: number | null | undefined): string =>
  paise ? String(Math.round(paise) / 100) : '';

function Room({ plan }: { plan: PlanView }) {
  const { status, saving, cycle, fixedBillsPaise, settings } = plan;
  const warning = status.level === 'ok' ? null : alertText(status, status.level);
  return (
    <section aria-label="Left to spend" className={ui.card + ' flex flex-col gap-3'}>
      {status.feasible ? (
        <>
          <p className={ui.muted}>Left to spend this month</p>
          <p className="font-serif text-4xl font-semibold tabular-nums">
            {formatINR(status.leftPaise)}
          </p>
          <p className="text-sm">
            About <strong>{formatINR(status.dailyPacePaise)}</strong> a day for the next{' '}
            {status.daysLeft} day{status.daysLeft === 1 ? '' : 's'}.
          </p>
          <div
            role="progressbar"
            aria-label="Spending room used"
            aria-valuenow={Math.min(100, status.usedPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
          >
            <div
              className={
                'h-full ' +
                (status.level === 'over'
                  ? 'bg-red-600'
                  : status.level === 'ok'
                    ? 'bg-teal-700'
                    : 'bg-amber-500')
              }
              style={{ width: `${Math.min(100, status.usedPercent)}%` }}
            />
          </div>
          <p className={ui.muted}>
            {formatINR(status.spentPaise)} spent of {formatINR(status.poolPaise)} (
            {status.usedPercent}
            %)
          </p>
        </>
      ) : (
        <p role="alert" className={ui.error}>
          {alertText(status, 'over').body}
        </p>
      )}
      {warning && status.feasible && (
        <p role="status" className={ui.error}>
          <strong>{warning.title}.</strong> {warning.body}
        </p>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 text-sm underline">
          How this is worked out
        </summary>
        <dl className="flex flex-col gap-1 text-sm tabular-nums">
          <div className="flex justify-between">
            <dt>Income you expect</dt>
            <dd>{formatINR(settings.monthlyIncomePaise ?? 0)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Bills and EMIs this cycle</dt>
            <dd>− {formatINR(fixedBillsPaise)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Set aside for your target</dt>
            <dd>− {formatINR(saving?.monthlyPaise ?? 0)}</dd>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-1 font-medium dark:border-slate-800">
            <dt>Room to spend</dt>
            <dd>{formatINR(Math.max(0, status.poolPaise))}</dd>
          </div>
        </dl>
        <p className={ui.muted + ' mt-2'}>
          This cycle runs {cycle.start} to {cycle.end}. Bills, EMIs, transfers, one-off purchases
          and projects you keep apart are not counted as everyday spending.
        </p>
      </details>
    </section>
  );
}

function Target({ plan }: { plan: PlanView }) {
  const { settings, saving } = plan;
  const [error, setError] = useState<string | null>(null);
  if (!saving || settings.savingsTargetPaise === null) return null;
  const target = settings.savingsTargetPaise;
  const percent =
    target === 0 ? 100 : Math.min(100, Math.floor((settings.savingsSavedPaise * 100) / target));

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const amount = typedToPaise(
      String(new FormData(form).get('amount') ?? '').replace(/[,₹\s]/g, ''),
    );
    if (amount < 1) return setError('Enter how much you set aside.');
    try {
      await saveSettings({ savingsSavedPaise: settings.savingsSavedPaise + amount });
      setError(null);
      form.reset();
    } catch (e) {
      setError(messageFor(e, 'Could not save that. Saving needs a connection.'));
    }
  }

  return (
    <section aria-label="Savings target" className={ui.card + ' flex flex-col gap-3'}>
      <h2 className="font-medium">Savings target</h2>
      <p className="text-sm">
        <strong>{formatINR(settings.savingsSavedPaise)}</strong> saved of {formatINR(target)} (
        {percent}%)
      </p>
      <div
        role="progressbar"
        aria-label="Savings progress"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div className="h-full bg-teal-700" style={{ width: `${percent}%` }} />
      </div>
      {saving.done ? (
        <p role="status">You have reached your target.</p>
      ) : (
        <p className="text-sm">
          {formatINR(saving.remainingPaise)} to go over {saving.monthsLeft} month
          {saving.monthsLeft === 1 ? '' : 's'}: set aside{' '}
          <strong>{formatINR(saving.monthlyPaise)}</strong> each month.
        </p>
      )}
      <form onSubmit={add} className="flex gap-2" noValidate>
        <label className={ui.label + ' flex-1'}>
          I set aside (₹)
          <input name="amount" inputMode="decimal" className={ui.input} placeholder="0" />
        </label>
        <button type="submit" className={ui.secondary + ' self-end'}>
          Add
        </button>
      </form>
      {error && (
        <p role="alert" className={ui.error}>
          {error}
        </p>
      )}
    </section>
  );
}

export default function SavingsPage() {
  const settings = useSavingsSettings();
  const plan = useSavingsPlan();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const money = (name: string) =>
      typedToPaise(String(form.get(name) ?? '').replace(/[,₹\s]/g, ''));
    const income = money('income');
    const target = money('target');
    const deadline = String(form.get('deadline') ?? '');
    const day = Number(form.get('cycleStartDay'));
    if (income < 1) return setError('Enter the income you expect each month.');
    if (!Number.isInteger(day) || day < 1 || day > 31)
      return setError('The cycle start day is 1 to 31.');
    if (target > 0 && !/^\d{4}-\d{2}$/.test(deadline)) {
      return setError('Choose the month you want to reach your target by.');
    }
    setBusy(true);
    setSaved(false);
    try {
      await saveSettings({
        monthlyIncomePaise: income,
        savingsTargetPaise: target > 0 ? target : null,
        savingsDeadlineMonth: target > 0 ? deadline : null,
        savingsSavedPaise: money('saved'),
        cycleStartDay: day,
        alertSensitivity: String(form.get('sensitivity')) as AlertSensitivity,
        alertEveryPayment: form.get('everyPayment') === 'on',
      });
      setError(null);
      setSaved(true);
    } catch (e) {
      setError(messageFor(e, 'Could not save your plan. Saving needs a connection.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={ui.page}>
      <header className="flex items-center justify-between">
        <h1 className={ui.title}>Savings plan</h1>
        <Link href="/more" className={ui.link + ' min-h-12'}>
          Back
        </Link>
      </header>
      <p className={ui.muted}>
        Say how much you want to save and by when. Each month that amount is set aside first, and
        what is left after your bills is what you can spend.
      </p>

      {plan && <Room plan={plan} />}
      {plan && <Target plan={plan} />}

      <section aria-label="Plan settings" className={ui.card}>
        <h2 className="mb-3 font-medium">{plan ? 'Change your plan' : 'Set up your plan'}</h2>
        {settings === undefined ? (
          <Loading />
        ) : (
          <form
            key={
              settings
                ? JSON.stringify([settings.monthlyIncomePaise, settings.savingsTargetPaise])
                : 'new'
            }
            onSubmit={save}
            className="flex flex-col gap-3"
            noValidate
          >
            <label className={ui.label}>
              Income you expect each month (₹)
              <input
                name="income"
                inputMode="decimal"
                defaultValue={plain(settings?.monthlyIncomePaise)}
                className={ui.input}
                placeholder="60000"
              />
            </label>
            <label className={ui.label}>
              Amount you want to save (₹, leave empty for none)
              <input
                name="target"
                inputMode="decimal"
                defaultValue={plain(settings?.savingsTargetPaise)}
                className={ui.input}
                placeholder="100000"
              />
            </label>
            <label className={ui.label}>
              Reach it by
              <input
                name="deadline"
                type="month"
                defaultValue={settings?.savingsDeadlineMonth ?? ''}
                className={ui.input}
              />
            </label>
            <label className={ui.label}>
              Already saved towards it (₹)
              <input
                name="saved"
                inputMode="decimal"
                defaultValue={plain(settings?.savingsSavedPaise)}
                className={ui.input}
                placeholder="0"
              />
            </label>
            <label className={ui.label}>
              Your month starts on day
              <input
                name="cycleStartDay"
                inputMode="numeric"
                defaultValue={settings?.cycleStartDay ?? 1}
                className={ui.input}
              />
              <span className={ui.muted}>
                1 is the calendar month. Use your salary day if you prefer.
              </span>
            </label>
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-1 text-sm">Warn me when I am spending too fast</legend>
              {SENSITIVITY.map(([value, label, hint]) => (
                <label key={value} className="flex min-h-11 items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="sensitivity"
                    value={value}
                    defaultChecked={(settings?.alertSensitivity ?? 'BALANCED') === value}
                    className="mt-1 h-5 w-5"
                  />
                  <span>
                    {label}
                    <span className={ui.muted + ' block'}>{hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="flex min-h-11 items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="everyPayment"
                defaultChecked={settings?.alertEveryPayment ?? false}
                className="mt-1 h-5 w-5"
              />
              <span>
                Warn me on every payment once most of my room is used
                <span className={ui.muted + ' block'}>
                  Off by default: frequent alerts tend to get ignored.
                </span>
              </span>
            </label>
            <button type="submit" className={ui.primary} disabled={busy}>
              {busy ? (
                <>
                  <Spinner />
                  Saving…
                </>
              ) : (
                'Save plan'
              )}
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
        )}
      </section>
    </main>
  );
}
