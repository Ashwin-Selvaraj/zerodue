import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './api';
import {
  attempt,
  clearNotices,
  dismissNotice,
  getNotices,
  reportError,
  showError,
} from './notices';

afterEach(() => {
  clearNotices();
  vi.restoreAllMocks();
});

describe('notices', () => {
  it('shows a message once even if it repeats', () => {
    showError('Oops');
    showError('Oops');
    expect(getNotices().map((n) => n.message)).toEqual(['Oops']);
  });

  it('keeps only the latest three and can dismiss one', () => {
    ['a', 'b', 'c', 'd'].forEach(showError);
    expect(getNotices().map((n) => n.message)).toEqual(['b', 'c', 'd']);
    dismissNotice(getNotices()[0]!.id);
    expect(getNotices().map((n) => n.message)).toEqual(['c', 'd']);
  });

  it('reportError logs and shows a plain message', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const shown = reportError(new ApiError(429, 'Request failed (429)'));
    expect(shown).toMatch(/Too many attempts/);
    expect(getNotices()).toHaveLength(1);
    expect(log).toHaveBeenCalled();
  });

  it('attempt reports a failure and returns false, or returns true on success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await attempt(() => Promise.resolve(), 'x')).toBe(true);
    expect(getNotices()).toHaveLength(0);
    expect(
      await attempt(() => {
        throw new TypeError('internal');
      }, 'Could not save the loan.'),
    ).toBe(false);
    expect(getNotices().map((n) => n.message)).toEqual(['Could not save the loan.']);
  });
});
