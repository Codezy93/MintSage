import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/server/session'
import { setupStatus } from '@/lib/server/setup'

/** Entry: Unlock first, then Setup until Plaid, a bank and AI all work, then Home. */
export default async function Entry() {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const status = await setupStatus(owner.id)
  redirect(status.complete ? '/dashboard' : '/setup')
}
