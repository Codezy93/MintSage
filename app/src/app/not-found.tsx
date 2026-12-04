import Link from 'next/link'
import { Wordmark } from '@/components/app/logo'
import { Button } from '@/components/ui/button'

export default function NotFound() {
  return (
    <main className="box-border flex min-h-screen flex-col bg-mint px-4 py-8 text-paper sm:px-6">
      <div className="mx-auto w-full max-w-[1120px]">
        <Wordmark size={28} />
      </div>
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-col items-start gap-6 pt-[72px]">
        <h1 className="type-display m-0">Page not found</h1>
        <p className="type-lead m-0 max-w-[480px]">That address isn&rsquo;t part of MintSage.</p>
        <Button asChild variant="highlight">
          <Link href="/">Go to Home</Link>
        </Button>
      </div>
    </main>
  )
}
