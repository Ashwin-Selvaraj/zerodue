import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request, setAccessToken } from './api';
import { getBusyCount, resetBusyForTests, subscribeBusy, trackBusy } from './busy';

afterEach(() => {
  resetBusyForTests();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('busy', () => {
  it('counts a request until it settles, however it ends, and tells listeners', async () => {
    const seen: number[] = [];
    const stop = subscribeBusy(() => seen.push(getBusyCount()));
    let finish!: (v: string) => void;
    const slow = trackBusy(new Promise<string>((resolve) => (finish = resolve)));
    expect(getBusyCount()).toBe(1);
    finish('done');
    await expect(slow).resolves.toBe('done');
    expect(getBusyCount()).toBe(0);

    await expect(trackBusy(Promise.reject(new Error('no')))).rejects.toThrow('no');
    expect(getBusyCount()).toBe(0);
    stop();
    expect(seen).toEqual([1, 0, 1, 0]);
    trackBusy(Promise.resolve());
    expect(seen).toHaveLength(4); // unsubscribed
    await Promise.resolve();
  });

  it('counts overlapping requests', async () => {
    const a = trackBusy(new Promise((r) => setTimeout(r, 5)));
    const b = trackBusy(new Promise((r) => setTimeout(r, 10)));
    expect(getBusyCount()).toBe(2);
    await Promise.all([a, b]);
    expect(getBusyCount()).toBe(0);
  });
});

describe('requests and the waiting indicator', () => {
  it('count while waiting for the server, but not background work', async () => {
    let release!: () => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = () =>
            resolve(
              new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              }),
            );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const visible = request('/me');
    await Promise.resolve();
    expect(getBusyCount()).toBe(1);
    release();
    await visible;
    expect(getBusyCount()).toBe(0);

    const background = request('/sync/pull', { quiet: true });
    await Promise.resolve();
    expect(getBusyCount()).toBe(0);
    release();
    await background;
  });

  it('stop counting when the server cannot be reached or answers with an error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('down')));
    await expect(request('/me')).rejects.toThrow();
    expect(getBusyCount()).toBe(0);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 500 })));
    await expect(request('/me')).rejects.toBeInstanceOf(ApiError);
    expect(getBusyCount()).toBe(0);
  });
});
