'use client'

import { cn } from '@/lib/utils'

/** Small pressed-state toggle group (design: `.seg`). */
function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="flex gap-0.5 rounded-lg bg-paper p-[3px]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            'min-h-9 cursor-pointer rounded-md border-0 bg-transparent px-3 text-sm font-medium text-slate',
            'aria-pressed:bg-white aria-pressed:text-ink aria-pressed:shadow-[0_0_0_1px_var(--field)]'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export { Segmented }
