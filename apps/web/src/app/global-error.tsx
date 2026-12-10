'use client';

/** Last resort when the whole app fails to start. It cannot rely on the layout, styles or providers. */
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en-IN">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 24 }}>
        <main style={{ maxWidth: 420, margin: '0 auto' }}>
          <h1 style={{ fontSize: 24 }}>ZeroDue could not start</h1>
          <p
            role="alert"
            style={{ background: '#fef2f2', color: '#7f1d1d', padding: 16, borderRadius: 12 }}
          >
            Something went wrong. Your data on this device is safe. Try again, and if it keeps
            happening, reload the page.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              minHeight: 48,
              width: '100%',
              borderRadius: 12,
              border: 0,
              background: '#0f766e',
              color: 'white',
              fontSize: 16,
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
