import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/local/session'
import { Wordmark } from '@/components/app/logo'
import { CodeHelp, UnlockForm } from './unlock-form'

export const metadata: Metadata = { title: 'Unlock' }

export default async function Unlock() {
  if (await verifiedUser()) redirect('/')
  return (
    <main className="box-border flex min-h-screen flex-col bg-mint px-4 py-8 text-paper sm:px-6">
      <div className="mx-auto flex w-full max-w-[1120px] items-center">
        <Wordmark size={28} />
      </div>
      <div className="mx-auto flex w-full max-w-[1120px] flex-1 flex-wrap items-start gap-x-[72px] gap-y-10 pt-[72px] pb-10">
        <div className="min-w-0 flex-[1_1_440px]">
          <h1 className="type-display fade-rise m-0">Unlock MintSage</h1>
          <p className="type-lead fade-rise fade-rise-1 mt-6 mb-0 max-w-[440px] text-paper">
            Paste the unlock code from your MintSage containers.
          </p>
        </div>
        <div className="fade-rise fade-rise-2 flex min-w-0 flex-[0_1_420px] flex-col gap-7">
          <UnlockForm />
          <CodeHelp />
        </div>
      </div>
    </main>
  )
}
