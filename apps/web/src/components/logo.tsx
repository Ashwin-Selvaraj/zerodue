/**
 * The ZeroDue mark: a zero sitting on the double rule an accountant draws under a final total.
 * Animated, the ring draws itself closed and the two rules slide in after it, then it wipes and starts
 * again (the animation is in globals.css and stops for people who ask their device to reduce motion).
 */
export function LogoMark({
  size = 48,
  animated = false,
  title = 'ZeroDue',
  className,
}: {
  size?: number;
  animated?: boolean;
  title?: string | null;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 108 108"
      width={size}
      height={size}
      role={title ? 'img' : undefined}
      aria-label={title ?? undefined}
      aria-hidden={title ? undefined : true}
      className={
        [animated ? 'zd-anim' : '', className ?? ''].filter(Boolean).join(' ') || undefined
      }
    >
      <g
        transform="translate(54 54) scale(0.8) translate(-54 -54)"
        fill="none"
        strokeLinecap="round"
      >
        <circle
          className="zd-ring stroke-teal-700 dark:stroke-slate-100"
          cx="54"
          cy="45"
          r="19"
          strokeWidth="11"
          transform="rotate(-90 54 45)"
        />
        <path
          className="zd-rule zd-rule-1 stroke-teal-700 dark:stroke-slate-100"
          d="M26 74H82"
          strokeWidth="5"
        />
        <path className="zd-rule zd-rule-2 stroke-amber-500" d="M26 85H82" strokeWidth="5" />
      </g>
    </svg>
  );
}
