/**
 * Counts the requests to the server that are in flight, so the screen can show that something is
 * taking a while. Background work (syncing, reminders) is not counted: it should never look like the
 * person has to wait.
 */
let active = 0;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export function subscribeBusy(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const getBusyCount = (): number => active;

/** Counts `work` as busy until it settles, whatever way it ends. */
export function trackBusy<T>(work: Promise<T>): Promise<T> {
  active += 1;
  emit();
  return work.finally(() => {
    active -= 1;
    emit();
  });
}

export function resetBusyForTests(): void {
  active = 0;
  emit();
}
