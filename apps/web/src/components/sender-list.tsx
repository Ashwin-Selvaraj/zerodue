'use client';

import type { MeResponse } from '@zerodue/shared';
import { useEffect, useState, type FormEvent } from 'react';
import { request } from '@/lib/api';
import { messageFor } from '@/lib/errors';
import { parseSenderLines } from '@/lib/senders';
import { ui } from './ui';
import { Spinner } from './loading';

/** Which senders the phone reads payment messages from, one pattern per line. */
export function SenderList() {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    request<MeResponse>('/me')
      .then((me) => setText(me.settings.smsSenderAllowList.join('\n')))
      .catch((e) => setError(messageFor(e, 'Could not load your sender list.')));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const parsed = parseSenderLines(text ?? '');
    if ('problem' in parsed) return setError(parsed.problem);
    setBusy(true);
    setError(null);
    try {
      await request('/me/settings', { method: 'PATCH', body: { smsSenderAllowList: parsed.list } });
      setText(parsed.list.join('\n'));
      setSaved(true);
    } catch (e) {
      setError(messageFor(e, 'Could not save the sender list.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <details>
      <summary className="min-h-11 cursor-pointer py-3 text-sm underline">
        Banks the phone reads
      </summary>
      <form onSubmit={save} className="flex flex-col gap-2">
        <p className={ui.muted}>
          The phone only reads messages from these senders, one per line. Use <code>*</code> for
          “anything”: <code>*-SBI*</code> covers <code>AD-SBIINB-S</code> and <code>VK-SBIUPI</code>
          . Look at the sender name in your Messages app and add one if a bank is missing.
        </p>
        <textarea
          aria-label="Sender names"
          rows={7}
          value={text ?? ''}
          disabled={text === null}
          onChange={(e) => {
            setText(e.target.value);
            setSaved(false);
          }}
          className={ui.input + ' py-3 font-mono'}
        />
        <button type="submit" className={ui.secondary} disabled={busy || text === null}>
          {busy ? (
            <>
              <Spinner />
              Saving…
            </>
          ) : (
            'Save'
          )}
        </button>
        {saved && (
          <p role="status" className={ui.muted}>
            Saved. The phone picks it up the next time you open the app or a message arrives.
          </p>
        )}
        {error && (
          <p role="alert" className={ui.error}>
            {error}
          </p>
        )}
      </form>
    </details>
  );
}
