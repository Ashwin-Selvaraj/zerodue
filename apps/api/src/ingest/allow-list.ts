/**
 * Sender names the phone is allowed to read payment messages from. `*` matches anything, and the
 * one-letter category operators add (`AX-ICICIT-S`) is ignored. Common sender ids of large Indian
 * banks; a name that is not here can be added in the web app under More → Phone capture.
 */
export const DEFAULT_ALLOW_LIST = [
  '*-ICICI*',
  '*-SBI*',
  '*-BOB*',
  '*-BARODA*',
  '*-KVB*',
  '*-KARUR*',
];

/** What accounts were given before the list covered more than ICICI. */
const FIRST_DEFAULT = ['*-ICICIB', '*-ICICIT', '*-ICICIS'];

const sameList = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/**
 * The list to use for someone's stored setting. An account that still has the first default (it
 * never chose a list) gets the current default; a list the person edited is used as it is.
 */
export function effectiveAllowList(stored: string[] | null | undefined): string[] {
  if (!stored || sameList(stored, FIRST_DEFAULT)) return DEFAULT_ALLOW_LIST;
  return stored;
}
