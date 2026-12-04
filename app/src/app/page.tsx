import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/local/session'
import { setupStatus } from '@/lib/local/setup'

/** Entry: Unlock first, then Setup until Plaid, a bank and AI all work, then Home. */
export default async function Entry() {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const status = await setupStatus(owner.id)
  redirect(status.complete ? '/dashboard' : '/setup')
}
