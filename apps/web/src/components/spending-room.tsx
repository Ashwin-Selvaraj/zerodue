'use client';

import { alertText, formatINR } from '@zerodue/shared';
import Link from 'next/link';
import { useSavingsPlan } from '@/lib/savings';
import { ui } from './ui';

/** Home: how much is left to spend this month after bills and the amount set aside for savings. */
export function SpendingRoomCard() {
  const plan = useSavingsPlan();
  if (plan === undefined) return null;
  if (plan === null) {
    return (
      <Link href="/savings" className={ui.card + ' flex items-center justify-between'}>
        <span>Set a savings target and see what you can spend each day.</span>
        <span className={ui.link}>Set up</span>
      </Link>
    );
  }
  const { status, saving } = plan;
  const warning = status.level === 'ok' ? null : alertText(status, status.level);
  return (
    <Link
      href="/savings"
      aria-label="Left to spend"
      className={
        ui.card + ' flex flex-col gap-1' + (status.level === 'over' ? 'border-red-400' : '')
      }
    >
      <p className={ui.muted}>
        Left to spend this month
        {saving && !saving.done ? ` after saving ${formatINR(saving.monthlyPaise)}` : ''}
      </p>
      {status.feasible ? (
        <>
          <p className="font-serif text-3xl font-semibold tabular-nums">
            {formatINR(status.leftPaise)}
          </p>
          <p className={ui.muted}>
            About {formatINR(status.dailyPacePaise)} a day for {status.daysLeft} more day
            {status.daysLeft === 1 ? '' : 's'}
          </p>
        </>
      ) : (
        <p className="text-sm">Your income does not cover bills and your savings amount.</p>
      )}
      {warning && (
        <p role="status" className="mt-1 text-sm text-red-800 dark:text-red-200">
          {warning.title}
        </p>
      )}
    </Link>
  );
}
