import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { AppHeader, type Section } from './app-header'

/**
 * Green band with the header, a large statement headline and actions.
 * Content below overlaps the band (`overlap`) so the first card sits on its edge.
 */
export function PageHero({
  current,
  owner,
  title,
  lead,
  actions,
  children,
  width = 'wide',
  overlap = true,
  mood = 'calm',
}: {
  current: Section
  owner: string
  title: ReactNode
  lead?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  width?: 'wide' | 'narrow'
  overlap?: boolean
  /** `alert` warms the band when money needs attention. */
  mood?: 'calm' | 'alert'
}) {
  return (
    <div className="hero-band text-paper" data-mood={mood}>
      <AppHeader current={current} owner={owner} />
      <section
        className={cn(
          'mx-auto box-border flex w-full flex-wrap items-end justify-between gap-7 px-4 pt-10 sm:px-6',
          width === 'wide' ? 'max-w-[1240px]' : 'max-w-[920px]',
          overlap ? 'pb-16' : 'pb-12'
        )}
      >
        <div className="max-w-[800px] flex-[1_1_560px]">
          <h1 className="type-display fade-rise m-0">{title}</h1>
          {lead && <p className="type-lead fade-rise fade-rise-1 mt-6 mb-0 max-w-[580px] text-paper">{lead}</p>}
        </div>
        {actions && <div className="fade-rise fade-rise-2 flex flex-wrap gap-3">{actions}</div>}
        {children}
      </section>
    </div>
  )
}

/** Main column under the hero. */
export function PageBody({
  children,
  width = 'wide',
  overlap = true,
  className,
}: {
  children: ReactNode
  width?: 'wide' | 'narrow'
  overlap?: boolean
  className?: string
}) {
  return (
    <main
      className={cn(
        'mx-auto box-border flex w-full flex-1 flex-col gap-4 px-4 pb-16 sm:px-6',
        width === 'wide' ? 'max-w-[1240px]' : 'max-w-[920px]',
        overlap && '-mt-8',
        className
      )}
    >
      {children}
    </main>
  )
}
