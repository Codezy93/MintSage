import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'

import { cn } from '@/lib/utils'

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-display text-sm font-semibold leading-tight no-underline transition-transform duration-300 ease-out hover:scale-[1.03] motion-reduce:hover:scale-100 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        /** White surface with a grey outline. */
        outline: 'border-field bg-white text-ink hover:text-ink',
        /** Mint call to action. */
        primary: 'border-mint bg-mint text-white hover:text-white',
        /** Lemon highlight, used on the green hero band. */
        highlight: 'border-lemon bg-lemon text-ink hover:text-ink',
        /** Transparent with a light outline, used on the green hero band. */
        ghost: 'border-paper bg-transparent text-paper hover:text-white',
        /** Text-only action. */
        text: 'border-transparent bg-transparent text-mint-deep hover:text-ink',
        /** Quiet destructive action. */
        danger: 'border-danger-edge bg-white text-danger hover:text-danger',
        /** Confirmed destructive action. */
        destructive: 'border-danger bg-danger text-white hover:text-white',
      },
      size: {
        default: 'min-h-11 px-5',
        lg: 'min-h-12 px-[22px]',
        sm: 'min-h-9 px-3',
        xs: 'min-h-8 px-3 text-sm',
      },
    },
    defaultVariants: { variant: 'outline', size: 'default' },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
