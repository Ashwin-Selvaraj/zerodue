import type { AuthResponse } from '@zerodue/shared';
import { trackBusy } from './busy';

/** The server answered with a non-2xx status. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The server could not be reached (offline, DNS, CORS, server down). */
export class NetworkError extends Error {
  constructor(message = 'Network unavailable') {
    super(message);
    this.name = 'NetworkError';
  }
}

// The access token lives in memory only; the refresh token is an httpOnly cookie the browser holds.
let accessToken: string | null = null;
let refreshInFlight: Promise<AuthResponse | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
}

async function send(
  path: string,
  init: RequestInit & { token?: string | null; quiet?: boolean },
): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set('Content-Type', 'application/json');
  if (init.token) headers.set('Authorization', `Bearer ${init.token}`);
  try {
    const { quiet, ...rest } = init;
    const call = fetch(`${baseUrl()}${path}`, { ...rest, headers, credentials: 'include' });
    return await (quiet ? call : trackBusy(call));
  } catch {
    throw new NetworkError();
  }
}

const FIELD_LABELS: Record<string, string> = {
  email: 'Email',
  password: 'Password',
  name: 'Name',
};

/** Turns the server's list of field problems into one sentence a person can act on. */
export function describeValidationErrors(body: unknown): string | null {
  const errors = (body as { errors?: unknown } | undefined)?.errors;
  if (!Array.isArray(errors)) return null;
  const lines: string[] = [];
  for (const issue of errors) {
    const { message, path } = (issue ?? {}) as { message?: unknown; path?: unknown };
    if (typeof message !== 'string' || !message) continue;
    const field = Array.isArray(path) && typeof path[0] === 'string' ? path[0] : null;
    const label = field ? (FIELD_LABELS[field] ?? null) : null;
    const line = label ? `${label}: ${message}` : message;
    if (!lines.includes(line)) lines.push(line);
  }
  return lines.length > 0 ? lines.join('. ') + '.' : null;
}

async function toApiError(res: Response): Promise<ApiError> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    body = undefined;
  }
  const raw = (body as { message?: unknown } | undefined)?.message;
  const message =
    (res.status === 400 ? describeValidationErrors(body) : null) ??
    (typeof raw === 'string' && raw ? raw : `Request failed (${res.status})`);
  return new ApiError(res.status, message, body);
}

/**
 * Uses the refresh cookie to get a new access token.
 * Returns null when the session is gone (401); throws NetworkError when the server is unreachable,
 * so callers can distinguish "signed out" from "offline".
 */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshInFlight ??= (async () => {
    try {
      const res = await send('/auth/refresh', { method: 'POST' });
      if (res.status === 401) {
        accessToken = null;
        return null;
      }
      if (!res.ok) throw await toApiError(res);
      const session = (await res.json()) as AuthResponse;
      accessToken = session.accessToken;
      return session;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Skip the bearer token and the silent refresh (login/register). */
  anonymous?: boolean;
  /** Background work: do not show the "waiting" indicator while it runs. */
  quiet?: boolean;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, anonymous = false, quiet = false } = options;
  const init = { method, body: body === undefined ? undefined : JSON.stringify(body), quiet };

  let res = await send(path, { ...init, token: anonymous ? null : accessToken });
  if (res.status === 401 && !anonymous) {
    // Access token expired: refresh once and retry.
    if (await refreshSession()) res = await send(path, { ...init, token: accessToken });
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  register: async (input: { email: string; password: string; name?: string }) => {
    const session = await request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: input,
      anonymous: true,
    });
    accessToken = session.accessToken;
    return session;
  },
  login: async (input: { email: string; password: string }) => {
    const session = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: input,
      anonymous: true,
    });
    accessToken = session.accessToken;
    return session;
  },
  logout: async () => {
    try {
      await request<void>('/auth/logout', { method: 'POST', anonymous: true });
    } finally {
      accessToken = null;
    }
  },
};
