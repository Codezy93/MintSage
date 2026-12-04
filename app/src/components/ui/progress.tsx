import { cn } from '@/lib/utils'

/** Flat 6px progress bar. `value` is 0–1. */
function Progress({
  value,
  tone = 'mint',
  className,
  label,
  color: custom,
}: {
  value: number
  /** Any CSS colour; overrides `tone`. */
  color?: string
  tone?: 'mint' | 'ink' | 'danger' | 'stone'
  className?: string
  label?: string
}) {
  const color = { mint: 'bg-mint', ink: 'bg-ink', danger: 'bg-danger', stone: 'bg-stone' }[tone]
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <div
      className={cn('h-2 overflow-hidden rounded-full bg-hairline', className)}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label ? pct : undefined}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className={cn('block h-full rounded-full', !custom && color)} style={{ width: pct + '%', background: custom }} />
    </div>
  )
}

export { Progress }
