import * as React from 'react'

import { cn } from '@/lib/utils'

/** A label, a control and an optional hint stacked in one column. */
function Field({
  label,
  hint,
  htmlFor,
  className,
  children,
}: {
  label: React.ReactNode
  hint?: React.ReactNode
  htmlFor: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-[1_1_200px] flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <span className="lbl">{hint}</span>}
    </div>
  )
}

export { Field }
