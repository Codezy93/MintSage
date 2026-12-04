import * as React from 'react'

import { cn } from '@/lib/utils'

const fieldClass =
  'min-h-[46px] w-full min-w-0 rounded-lg border border-field bg-white px-3.5 text-base text-ink placeholder:text-stone disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-danger'

function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(fieldClass, className)} {...props} />
}

function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="select" className={cn(fieldClass, 'px-2.5', className)} {...props} />
}

export { Input, Select, fieldClass }
