'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { ui } from '@/components/ui';

/** Shown when a screen crashes while drawing, instead of a blank page. */
export default function ScreenError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className={ui.page}>
      <h1 className={ui.title}>This screen hit a problem</h1>
      <p role="alert" className={ui.error}>
        Something went wrong while showing this screen. Your data on this device is safe.
      </p>
      <button type="button" className={ui.primary} onClick={reset}>
        Try again
      </button>
      <Link href="/" className={ui.secondary + ' flex items-center justify-center'}>
        Go to Home
      </Link>
    </main>
  );
}
