import Link from 'next/link'
import { Suspense } from 'react'
import { cn } from '@/lib/utils'
import { loadInbox } from '@/lib/inbox/server'
import { needsDecision } from '@/lib/inbox/types'
import { LockButton } from './lock-button'
import { Wordmark } from './logo'

export type Section = 'home' | 'plan' | 'inbox' | 'settings' | 'setup'

const LINKS: { id: Section; href: string; label: string }[] = [
  { id: 'home', href: '/dashboard', label: 'Home' },
  { id: 'plan', href: '/planning', label: 'Plan' },
  { id: 'inbox', href: '/inbox', label: 'Alerts' },
  { id: 'settings', href: '/settings', label: 'Settings' },
]

async function InboxCount({ owner }: { owner: string }) {
  const { view } = await loadInbox(owner)
  const count = view?.runs.filter(needsDecision).length ?? 0
  if (!count) return null
  return (
    <span className="num ml-2 inline-flex items-center rounded-full bg-lemon px-2 py-px text-xs font-medium leading-tight text-ink">
      {count}
      <span className="sr-only"> {count === 1 ? 'alert needs' : 'alerts need'} you</span>
    </span>
  )
}

/** Green top bar shared by every authenticated page. */
export function AppHeader({ current, owner }: { current: Section; owner: string }) {
  return (
    <header className="border-b border-mint-line">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-7 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/dashboard" className="text-white no-underline hover:text-white">
          <Wordmark />
        </Link>
        {current === 'setup' ? (
          <span className="flex-1" />
        ) : (
          <nav aria-label="Main" className="order-last flex w-full flex-wrap gap-1 sm:order-none sm:w-auto sm:flex-1">
            {LINKS.map((link) => (
              <Link
                key={link.id}
                href={link.href}
                aria-current={link.id === current ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center border-b-2 border-transparent px-3 font-display text-sm font-medium text-paper no-underline hover:text-white',
                  link.id === current && 'border-lemon text-white'
                )}
              >
                {link.label}
                {link.id === 'inbox' && (
                  <Suspense fallback={null}>
                    <InboxCount owner={owner} />
                  </Suspense>
                )}
              </Link>
            ))}
          </nav>
        )}
        <LockButton />
      </div>
    </header>
  )
}
