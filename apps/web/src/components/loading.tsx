import { LogoMark } from './logo';

/**
 * Shown while something loads: the animated mark and a short line. `fullScreen` is for the moment the
 * app opens; the default fits inside a page.
 */
export function Loading({
  label = 'Loading…',
  fullScreen = false,
}: {
  label?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      role="status"
      className={
        'flex flex-col items-center justify-center gap-3 text-slate-600 dark:text-slate-400 ' +
        (fullScreen ? 'min-h-screen' : 'py-10')
      }
    >
      <LogoMark animated size={fullScreen ? 88 : 56} title={null} />
      <span className="text-sm">{label}</span>
    </div>
  );
}

/** A small turning ring for buttons that are waiting for an answer. */
export function Spinner({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`zd-spin mr-2 inline-block h-4 w-4 rounded-full border-2 border-current border-t-transparent align-[-2px] ${className}`}
    />
  );
}
