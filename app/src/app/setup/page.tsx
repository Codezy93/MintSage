import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/local/session'
import { setupStatus } from '@/lib/local/setup'
import { accountList, linkedBank } from '@/lib/local/bank'
import { PageBody, PageHero } from '@/components/app/page-hero'
import { Button } from '@/components/ui/button'
import { SetupSteps } from './setup-steps'

export const metadata: Metadata = { title: 'Set up' }

export default async function Setup() {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const status = await setupStatus(owner.id)
  const bank = status.bank.connected ? await linkedBank(owner.id) : null
  const count = Number(status.done.keys) + Number(status.done.bank) + Number(status.done.ai)
  const bankLine = bank
    ? [bank.institution, bank.accounts.length ? `${bank.accounts.length} ${bank.accounts.length === 1 ? 'account' : 'accounts'}` : null]
        .filter(Boolean)
        .join(' · ')
    : null

  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="setup"
        owner={owner.id}
        width="narrow"
        title="Set up MintSage"
        lead={
          <>
            <span className="num">{count}</span> of 3 done.
          </>
        }
      />
      <PageBody width="narrow" className="-mt-10 gap-3.5">
        {status.complete && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-lemon px-6 py-5 text-ink">
            <div>
              <div className="type-h2">Ready</div>
              <div className="mt-1 text-sm">
                {`Transactions${bank?.institution ? ' from ' + bank.institution : ''} are loading, and ${status.prefs.model} answered its test.`}
              </div>
            </div>
            <Button asChild variant="primary">
              <Link href="/dashboard">Go to Home</Link>
            </Button>
          </div>
        )}
        <SetupSteps
          done={status.done}
          keysSaved={status.keys}
          bankLinked={status.bank.linked}
          bankConnected={status.bank.connected}
          bankLine={bankLine || accountList(bank) || null}
          provider={status.prefs.provider}
          model={status.prefs.model}
        />
        <p className="lbl mt-2.5 mb-0">
          Keys you don&rsquo;t keep on this device are cleared when the containers restart, and this page opens again. Kept keys are sealed in the database with a key from the identity volume.
        </p>
      </PageBody>
    </div>
  )
}
