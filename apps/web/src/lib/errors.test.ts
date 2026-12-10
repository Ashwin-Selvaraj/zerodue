import { BackupError } from '@zerodue/shared';
import { describe, expect, it } from 'vitest';
import { ApiError, NetworkError } from './api';
import { GENERIC_ERROR, isIgnorable, messageFor } from './errors';

describe('messageFor', () => {
  it('explains an unreachable server', () => {
    expect(messageFor(new NetworkError())).toMatch(/Cannot reach the server/);
  });

  it.each([
    [401, /session has ended/],
    [403, /not allowed/],
    [404, /could not be found/],
    [409, /conflicts/],
    [413, /too large/],
    [429, /Too many attempts/],
    [500, /server had a problem/],
    [503, /server had a problem/],
  ])('explains a %i from the server', (status, expected) => {
    expect(messageFor(new ApiError(status, `Request failed (${status})`))).toMatch(expected);
  });

  it('shows the server message for a validation failure, else the fallback', () => {
    expect(messageFor(new ApiError(400, 'Password: Use at least 10 characters.'))).toBe(
      'Password: Use at least 10 characters.',
    );
    expect(messageFor(new ApiError(400, 'Request failed (400)'), 'Could not save.')).toBe(
      'Could not save.',
    );
  });

  it('keeps the message of a deliberate error and of a backup error', () => {
    expect(messageFor(new Error('Loan not found'))).toBe('Loan not found');
    expect(messageFor(new BackupError('WRONG_PASSPHRASE', 'Wrong passphrase.'))).toBe(
      'Wrong passphrase.',
    );
  });

  it('hides technical errors behind the fallback', () => {
    expect(messageFor(new TypeError("Cannot read properties of undefined (reading 'x')"))).toBe(
      GENERIC_ERROR,
    );
    expect(messageFor('boom', 'Could not save the loan.')).toBe('Could not save the loan.');
    expect(messageFor(undefined)).toBe(GENERIC_ERROR);
  });

  it('explains a full or blocked device store', () => {
    expect(messageFor(new DOMException('full', 'QuotaExceededError'))).toMatch(/out of storage/);
    expect(messageFor(new DOMException('no', 'InvalidStateError'))).toMatch(/not letting ZeroDue/);
  });
});

describe('isIgnorable', () => {
  it('ignores aborted requests and ResizeObserver noise only', () => {
    expect(isIgnorable(new DOMException('x', 'AbortError'))).toBe(true);
    expect(
      isIgnorable(new Error('ResizeObserver loop completed with undelivered notifications.')),
    ).toBe(true);
    expect(isIgnorable(new Error('real problem'))).toBe(false);
    expect(isIgnorable('string')).toBe(false);
  });
});
