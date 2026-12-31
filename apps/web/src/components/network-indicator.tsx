'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { getBusyCount, subscribeBusy } from '@/lib/busy';
import { LogoMark } from './logo';

/** A request that takes longer than this gets a thin progress bar along the top. */
export const SHOW_BAR_AFTER_MS = 400;
/** One that takes longer than this also gets the mark and a "still working" line. */
export const SHOW_MESSAGE_AFTER_MS = 2500;

/** Tells the person the app is waiting on the server, without flashing for quick answers. */
export function NetworkIndicator() {
  const busy = useSyncExternalStore(
    subscribeBusy,
    () => getBusyCount() > 0,
    () => false,
  );
  const [bar, setBar] = useState(false);
  const [message, setMessage] = useState(false);

  useEffect(() => {
    if (!busy) {
      setBar(false);
      setMessage(false);
      return;
    }
    const first = setTimeout(() => setBar(true), SHOW_BAR_AFTER_MS);
    const second = setTimeout(() => setMessage(true), SHOW_MESSAGE_AFTER_MS);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, [busy]);

  return (
    <>
      {bar && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-teal-700/15"
        >
          <div className="zd-bar h-full w-1/3 bg-teal-700 dark:bg-teal-400" />
        </div>
      )}
      {message && (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-24 z-40 mx-auto flex w-fit items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm shadow-lg dark:border-slate-800 dark:bg-slate-900"
        >
          <LogoMark animated size={28} title={null} />
          Still working…
        </div>
      )}
    </>
  );
}
