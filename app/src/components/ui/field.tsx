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

/** A checkbox with a bold title and a muted explanation. */
function CheckboxField({
  title,
  hint,
  className,
  ...props
}: Omit<React.ComponentProps<'input'>, 'type' | 'title'> & { title: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-2.5 text-sm leading-normal', className)}>
      <input type="checkbox" className="mt-0.5 size-[18px] shrink-0 accent-mint" {...props} />
      <span>
        <b>{title}</b>
        {hint && (
          <>
            <br />
            <span className="lbl">{hint}</span>
          </>
        )}
      </span>
    </label>
  )
}

export { Field, CheckboxField }
