import { BackupError } from '@zerodue/shared';
import { ApiError, NetworkError } from './api';

export const GENERIC_ERROR = 'Something went wrong. Please try again.';

/** Browser and IndexedDB failures that mean the device cannot keep our data. */
const STORAGE_FULL = ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'];
const STORAGE_BROKEN = [
  'DatabaseClosedError',
  'OpenFailedError',
  'VersionError',
  'InvalidStateError',
  'SecurityError',
  'UnknownError',
];

/**
 * Turns anything that was thrown into one plain sentence for the person using the app.
 * Technical errors (a TypeError, a stack of internals) are never shown; the fallback says what
 * was being attempted instead, for example "Could not save the account."
 */
export function messageFor(error: unknown, fallback: string = GENERIC_ERROR): string {
  if (error instanceof NetworkError) {
    return 'Cannot reach the server. Check your connection and try again.';
  }
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
      case 422:
        return error.message.startsWith('Request failed') ? fallback : error.message;
      case 401:
        return 'Your session has ended. Sign in again.';
      case 403:
        return 'You are not allowed to do that.';
      case 404:
        return 'That could not be found. It may have been deleted.';
      case 409:
        return error.message.startsWith('Request failed')
          ? 'That conflicts with something that already exists.'
          : error.message;
      case 413:
        return 'That is too large to send.';
      case 429:
        return 'Too many attempts. Wait a minute and try again.';
      default:
        return error.status >= 500 ? 'The server had a problem. Try again in a moment.' : fallback;
    }
  }
  if (error instanceof BackupError) return error.message;

  const name = error instanceof Error || error instanceof DOMException ? error.name : '';
  if (STORAGE_FULL.includes(name)) {
    return 'This device is out of storage space. Free some space and try again.';
  }
  if (STORAGE_BROKEN.includes(name)) {
    return 'Your browser is not letting ZeroDue store data. Private browsing or blocked site data can cause this.';
  }

  // Errors our own code throws on purpose carry a readable message. Anything else (TypeError,
  // RangeError, DOMException...) is a bug or a platform failure and says nothing useful to a person.
  if (error instanceof Error && error.constructor === Error && error.message) return error.message;
  return fallback;
}

/** Rejections that are expected noise rather than something the person should be told about. */
export function isIgnorable(reason: unknown): boolean {
  const name = reason instanceof Error || reason instanceof DOMException ? reason.name : '';
  const message = reason instanceof Error ? reason.message : '';
  return name === 'AbortError' || message.includes('ResizeObserver loop');
}
