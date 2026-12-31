import { verifiedUser } from '@/lib/server/session'
import { database } from '@/lib/server/database'
import type { TransactionRecord } from '@/types/transactions'

/** Saved transactions for the unlocked profile, newest first. Used by Home's chat and the test suite. */
export async function GET() {
  const user = await verifiedUser()
  if (!user) return new Response(null, { status: 401 })
  const [row] = await database()`select transactions from plaid_tokens where id=${user.id}`
  const transactions = (Object.values(row?.transactions ?? {}) as TransactionRecord[]).sort((a, b) => b.date.localeCompare(a.date))
  return Response.json({ transactions }, { headers: { 'Cache-Control': 'private, no-store' } })
}
