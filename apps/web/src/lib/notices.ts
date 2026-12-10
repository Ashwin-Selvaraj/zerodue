import { GENERIC_ERROR, messageFor } from './errors';

export interface Notice {
  id: number;
  message: string;
}

/** How long a message stays before it goes away on its own. Errors are slow on purpose. */
export const NOTICE_MS = 12_000;

let notices: Notice[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export const subscribeNotices = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const getNotices = (): Notice[] => notices;

export function dismissNotice(id: number): void {
  notices = notices.filter((n) => n.id !== id);
  emit();
}

/** Shows an error message to the person. The same message twice in a row is shown once. */
export function showError(message: string): void {
  if (notices.some((n) => n.message === message)) return;
  const id = nextId++;
  // Keep the last few only: a burst of failures should not bury the screen.
  notices = [...notices, { id, message }].slice(-3);
  emit();
  if (typeof window !== 'undefined') window.setTimeout(() => dismissNotice(id), NOTICE_MS);
}

/** Logs the real error for developers and tells the person what went wrong in plain words. */
export function reportError(error: unknown, fallback: string = GENERIC_ERROR): string {
  const message = messageFor(error, fallback);
  console.error(error);
  showError(message);
  return message;
}

/**
 * Runs an action and reports any failure to the person instead of letting it vanish.
 * Resolves to true when the action finished, false when it failed.
 */
export async function attempt(work: () => unknown, fallback?: string): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    reportError(error, fallback);
    return false;
  }
}

/** Test helper: forgets every message. */
export function clearNotices(): void {
  notices = [];
  emit();
}
