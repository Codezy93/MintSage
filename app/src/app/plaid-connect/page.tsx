import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/server/session'
import { PageBody, PageHero } from '@/components/app/page-hero'
import ConnectBank from './connect-bank'

export const metadata: Metadata = { title: 'Link a bank' }

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const from = (await searchParams).from === 'setup' ? '/setup' : '/settings'
  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="settings"
        owner={owner.id}
        width="narrow"
        title="Link your bank"
        lead="You sign in to your bank inside Plaid's window. MintSage can't move your money."
      />
      <PageBody width="narrow" className="-mt-12">
        <ConnectBank returnTo={from} />
      </PageBody>
    </div>
  )
}
