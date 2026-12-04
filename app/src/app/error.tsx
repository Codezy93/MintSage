'use client'

import Link from 'next/link'
import { Wordmark } from '@/components/app/logo'
import { Button } from '@/components/ui/button'

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="box-border flex min-h-screen flex-col bg-mint px-4 py-8 text-paper sm:px-6">
      <div className="mx-auto w-full max-w-[1120px]">
        <Wordmark size={28} />
      </div>
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col items-start gap-6 pt-[72px]">
        <h1 className="type-display m-0">Something went wrong</h1>
        <p className="type-lead m-0 max-w-[520px]">
          MintSage couldn&rsquo;t load this page. Check that it&rsquo;s still running in the terminal, then try again. Your saved records aren&rsquo;t changed.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button variant="highlight" onClick={reset}>
            Try again
          </Button>
          <Button asChild variant="ghost">
            <Link href="/login">Unlock again</Link>
          </Button>
        </div>
      </div>
    </main>
  )
}
