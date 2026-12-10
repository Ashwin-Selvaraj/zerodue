'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { isIgnorable } from '@/lib/errors';
import {
  dismissNotice,
  getNotices,
  reportError,
  subscribeNotices,
  type Notice,
} from '@/lib/notices';

const NONE: Notice[] = [];

/**
 * Shows errors from anywhere in the app, and catches the ones nobody handled (a failed save inside
 * a button, a promise that was never awaited) so they are not silent.
 */
export function Notices() {
  const notices = useSyncExternalStore(subscribeNotices, getNotices, () => NONE);

  useEffect(() => {
    const onRejection = (event: PromiseRejectionEvent) => {
      if (isIgnorable(event.reason)) return;
      reportError(event.reason, 'Something went wrong. Your data on this device is safe.');
    };
    const onError = (event: ErrorEvent) => {
      if (isIgnorable(event.error ?? new Error(event.message))) return;
      reportError(event.error, 'Something went wrong. Your data on this device is safe.');
    };
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
  }, []);

  return (
    <div
      aria-live="assertive"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 mx-auto flex w-full max-w-md flex-col gap-2 px-4 md:max-w-2xl"
    >
      {notices.map((notice) => (
        <div
          key={notice.id}
          role="alert"
          className="pointer-events-auto flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 shadow-lg dark:border-red-900 dark:bg-red-950 dark:text-red-100"
        >
          <span className="flex-1">{notice.message}</span>
          <button
            type="button"
            aria-label="Dismiss"
            className="-my-2 -mr-2 min-h-11 min-w-11 rounded-lg text-lg leading-none"
            onClick={() => dismissNotice(notice.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
