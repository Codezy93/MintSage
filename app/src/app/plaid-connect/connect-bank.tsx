'use client'

import Link from 'next/link'
import { useBankLink } from '@/components/bank/use-bank-link'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'

export default function ConnectBank({ returnTo }: { returnTo: '/setup' | '/settings' }) {
  const link = useBankLink({ remember: true })

  if (link.phase === 'linked')
    return (
      <Card className="flex flex-col gap-4 p-7">
        <CardTitle>{link.institution ? `${link.institution} linked` : 'Bank linked'}</CardTitle>
        <p className="m-0 text-base text-slate">Transactions are loading. Home and Plan use them as soon as they arrive.</p>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild variant="primary">
            <Link href="/dashboard">Go to Home</Link>
          </Button>
          <Button asChild>
            <Link href={returnTo}>{returnTo === '/setup' ? 'Back to setup' : 'Back to Settings'}</Link>
          </Button>
        </div>
      </Card>
    )

  return (
    <Card className="flex flex-col gap-4 p-7">
      <CardTitle>Choose your bank in Plaid</CardTitle>
      <p className="m-0 text-base leading-relaxed text-slate">Transactions start loading as soon as Plaid&rsquo;s window closes.</p>
      <p className="text-sm text-slate">MintSage encrypts saved credentials in the database.</p>
      {link.error && (
        <p role="alert" className="m-0 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
          {link.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button variant="primary" onClick={link.start} disabled={link.busy} aria-busy={link.busy}>
          {link.phase === 'opening' ? 'Opening Plaid…' : link.busy ? 'Saving…' : 'Continue to Plaid'}
        </Button>
      </div>
      <p className="lbl m-0">
        Need Plaid keys first? Add them in <Link href={returnTo}>{returnTo === '/setup' ? 'Setup' : 'Settings'}</Link>.
      </p>
    </Card>
  )
}
