import 'server-only'
import { redirect } from 'next/navigation'
import { normalize } from '@/lib/transactions/normalize'
import { verifiedUser } from '@/lib/server/session'
import { database } from '@/lib/server/database'
import { bankToken } from '@/lib/server/service'
import { getPlaidClient } from '@/lib/plaid/config'
import type { TransactionRecord } from '@/types/transactions'

export default async function getTransactions() {
  const user = await verifiedUser()
  if (!user) redirect('/login')
  const [row] = await database()`select transactions,history_ready,history_checked from plaid_tokens where id=${user.id}`
  const transactions = Object.values(row?.transactions ?? {}) as TransactionRecord[]
  const updated = row?.history_checked ?? null
  return {transactions: transactions.sort((a,b) => b.date.localeCompare(a.date)), updated,
    ready: Boolean(row?.history_ready && Date.now() - Date.parse(updated) <= 48 * 3600_000)}

}

export async function syncOwner(owner:string) {
  const sql = database()
  for (let attempt = 0; attempt < 3; attempt++) {
    const [data] = await sql`select token,item_id,sync_cursor,sync_revision,transactions from plaid_tokens where id=${owner}`
    if (!data?.token) return null
    const token = await bankToken(data.token)
    if (!token) return null
    const plaidClient = await getPlaidClient()
    const changes = new Map<string, TransactionRecord>()
    const removed = new Set<string>()
    const replacedPending = new Set<string>()
    const remove = (id: string) => {
      changes.delete(id)
      removed.add(id)
    }
    let cursor: string | undefined = data.sync_cursor ?? undefined
    let ready = false
    try {
      while (true) {
        const page = (await plaidClient.transactionsSync({
          access_token: token, cursor, count: 500,
          options: { days_requested: 365, include_personal_finance_category: true },
        })).data
        for (const tx of [...page.added, ...page.modified]) {
          if (tx.pending_transaction_id) replacedPending.add(tx.pending_transaction_id)
          changes.set(tx.transaction_id, normalize(tx))
          removed.delete(tx.transaction_id)
        }
        for (const tx of page.removed) remove(tx.transaction_id)
        ready = page.transactions_update_status === 'HISTORICAL_UPDATE_COMPLETE'
        if (page.has_more && (!page.next_cursor || page.next_cursor === cursor)) throw new Error('Pagination stalled')
        cursor = page.next_cursor
        if (!page.has_more) break
      }
    } catch (error) {
      const provider = error as { response?: { data?: { error_code?: string } } }
      if (provider.response?.data?.error_code === 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION') continue
      throw new Error('Transaction sync failed. Refresh to retry.')
    }
    for (const id of replacedPending) remove(id)
    const [{committed}] = await sql`select public.commit_transaction_sync(${owner},${data.token},${data.sync_revision},
      ${cursor || null},${JSON.stringify(Object.fromEntries(changes))}::text::jsonb,${[...removed]}::text[]) as committed`
    if (!committed) continue
    const snapshot = new Map(Object.entries(data.transactions as Record<string, TransactionRecord>))
    for (const id of removed) snapshot.delete(id)
    for (const [id, tx] of changes) snapshot.set(id, tx)
    const transactions = [...snapshot.values()].sort((a,b) => b.date.localeCompare(a.date))
    const status = await plaidClient.itemGet({ access_token: token })
    const updated = status.data.status?.transactions?.last_successful_update
    const cutoff = new Date()
    cutoff.setUTCDate(cutoff.getUTCDate() - 59)
    const oldest = new Map<string, string>()
    for (const tx of transactions) {
      if (tx.currency === 'USD') oldest.set(tx.accountId, tx.date)
    }
    const fresh = !!updated && Date.now() - Date.parse(updated) <= 48 * 3600_000
    const covered = oldest.size > 0 && [...oldest.values()].every(date => date <= cutoff.toISOString().slice(0, 10))
    await sql`update plaid_tokens set history_checked=${updated ?? null},history_ready=${ready && fresh && covered}
      where id=${owner} and sync_revision=${data.sync_revision + 1} and token=${data.token}`
    await sql`insert into local_preferences(owner_id,last_sync) values(${owner},now())
      on conflict(owner_id) do update set last_sync=excluded.last_sync`
    if (process.env.MINTSAGE_ORIGIN) {
      const {planningData,recordBaseline}=await import('@/lib/planning/store')
      await recordBaseline(owner,await planningData(owner))
    }
    return { transactions, ready: ready && fresh && covered, updated }
  }
  throw new Error('Transaction history changed during sync. Refresh to retry.')
}
