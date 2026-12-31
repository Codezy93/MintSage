import 'server-only'
import { redirect } from 'next/navigation'
import { database } from '@/lib/server/database'
import { bankToken } from '@/lib/server/service'
import { getPlaidClient } from '@/lib/plaid/config'

export interface Preferences {
  provider: string
  model: string
  periodic_sync: boolean
  last_sync: string | null
  ai_verified_at: string | null
}

export async function preferences(owner: string): Promise<Preferences> {
  const [row] = await database()<Preferences[]>`select provider,model,periodic_sync,last_sync,ai_verified_at
    from local_preferences where owner_id=${owner}`
  return {
    provider: row?.provider ?? 'gemini',
    model: row?.model ?? '',
    periodic_sync: !!row?.periodic_sync,
    last_sync: row?.last_sync ?? null,
    ai_verified_at: row?.ai_verified_at ?? null,
  }
}

/** Whether Plaid application keys resolve (saved in the vault or supplied through environment variables). */
export async function plaidKeysReady() {
  return getPlaidClient().then(() => true, () => false)
}

/** Linked = a bank reference is stored. Connected = the vault still holds its access token. */
export async function bankState(owner: string) {
  const [row] = await database()`select token from plaid_tokens where id=${owner}`
  const linked = !!row?.token
  const connected = linked && !!(await bankToken(row.token).catch(() => null))
  return { linked, connected }
}

export interface SetupStatus {
  keys: boolean
  bank: { linked: boolean; connected: boolean }
  prefs: Preferences
  done: { keys: boolean; bank: boolean; ai: boolean }
  complete: boolean
}

/**
 * Plaid keys, a connected bank and a tested AI service are all required.
 * Nothing can be skipped: Home, Plan and Inbox stay behind Setup until all three pass.
 */
export async function setupStatus(owner: string): Promise<SetupStatus> {
  const [keys, bank, prefs] = await Promise.all([plaidKeysReady(), bankState(owner), preferences(owner)])
  const done = { keys, bank: bank.linked && bank.connected, ai: !!prefs.model && !!prefs.ai_verified_at }
  return { keys, bank, prefs, done, complete: done.keys && done.bank && done.ai }
}

/** Sends the person to Setup while a required step is missing. */
export async function requireSetup(owner: string) {
  const status = await setupStatus(owner)
  if (!status.complete) redirect('/setup')
  return status
}
