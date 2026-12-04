'use client'

import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

/**
 * Text with a light band sweeping across it. Used by the bklit chart loading
 * label. Colours come from `--color` (base) and `--shimmering-color` (band).
 */
export function ShimmeringText({ text, className, duration = 1.6 }: { text: string; className?: string; duration?: number }) {
  return (
    <span
      className={cn('inline-block bg-clip-text text-transparent motion-safe:animate-[shimmer_var(--shimmer-duration)_linear_infinite]', className)}
      style={
        {
          '--shimmer-duration': `${duration}s`,
          backgroundImage:
            'linear-gradient(90deg, var(--color, currentColor) 0%, var(--color, currentColor) 40%, var(--shimmering-color, currentColor) 50%, var(--color, currentColor) 60%, var(--color, currentColor) 100%)',
          backgroundSize: '250% 100%',
        } as CSSProperties
      }
    >
      <style>{'@keyframes shimmer{from{background-position:100% 0}to{background-position:-150% 0}}'}</style>
      {text}
    </span>
  )
}

export default ShimmeringText
