'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

function Switch({
  checked,
  onCheckedChange,
  className,
  ...props
}: Omit<React.ComponentProps<'button'>, 'onChange'> & { checked: boolean; onCheckedChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-0 p-[3px] transition-colors duration-300 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'justify-end bg-mint' : 'justify-start bg-field',
        className
      )}
      {...props}
    >
      <span className={cn('block size-[22px] rounded-full', checked ? 'bg-lemon' : 'bg-white')} />
    </button>
  )
}

export { Switch }
