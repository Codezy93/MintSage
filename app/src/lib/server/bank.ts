import 'server-only'
import { database } from '@/lib/server/database'
import { bankToken } from '@/lib/server/service'
import { getPlaidClient } from '@/lib/plaid/config'

export interface BankSummary {
  institution: string | null
  accounts: { name: string; mask: string | null }[]
}

/** Institution and account names for the linked bank, or null if it can't be reached. */
export async function linkedBank(owner: string): Promise<BankSummary | null> {
  try {
    const [row] = await database()`select token from plaid_tokens where id=${owner}`
    const token = row?.token && (await bankToken(row.token))
    if (!token) return null
    const client = await getPlaidClient()
    const { data } = await client.accountsGet({ access_token: token }, { timeout: 8000 })
    return {
      institution: data.item.institution_name ?? null,
      accounts: data.accounts.map((a) => ({ name: a.name, mask: a.mask ?? null })),
    }
  } catch {
    return null
  }
}

/** Number of saved transactions and when the bank last reported new data. */
export async function ledgerStats(owner: string) {
  const [row] = await database()`select (select count(*) from jsonb_object_keys(transactions))::int as count,
    history_checked from plaid_tokens where id=${owner}`
  return { count: Number(row?.count ?? 0), institutionTime: (row?.history_checked as string | null) ?? null }
}

export function accountList(bank: BankSummary | null) {
  return bank?.accounts.map((a) => (a.mask ? `${a.name} ••${a.mask}` : a.name)).join(', ') ?? ''
}
