'use client'

import { useCallback, useEffect, useState } from 'react'
import { usePlaidLink, type PlaidLinkOnExit, type PlaidLinkOnSuccess } from 'react-plaid-link'

export type LinkPhase = 'idle' | 'opening' | 'saving' | 'syncing' | 'linked'

/**
 * Opens Plaid Link, exchanges the public token on the server and then starts
 * a first transaction update. The bank sign-in happens inside Plaid's window.
 */
export function useBankLink({ remember, onLinked }: { remember: boolean; onLinked?: (institution: string | null) => void }) {
  const [phase, setPhase] = useState<LinkPhase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [wantOpen, setWantOpen] = useState(false)
  const [institution, setInstitution] = useState<string | null>(null)

  const onSuccess = useCallback<PlaidLinkOnSuccess>(
    async (publicToken, metadata) => {
      setWantOpen(false)
      setPhase('saving')
      try {
        const response = await fetch('/api/plaid/exchange-public-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ public_token: publicToken, remember }),
        })
        const payload = (await response.json().catch(() => ({}))) as { connected?: boolean }
        if (!response.ok || payload.connected !== true)
          throw new Error("MintSage couldn't save the bank connection. If you already linked a bank, disconnect it in Settings first.")
        const name = metadata.institution?.name ?? null
        setInstitution(name)
        setPhase('syncing')
        // First update can take a while; the bank stays linked even if it fails.
        await fetch('/api/account/sync', { method: 'POST' }).catch(() => null)
        setPhase('linked')
        onLinked?.(name)
      } catch (err) {
        setToken(null)
        setError(err instanceof Error ? err.message : "Couldn't link the bank.")
        setPhase('idle')
      }
    },
    [remember, onLinked]
  )

  const onExit = useCallback<PlaidLinkOnExit>((plaidError) => {
    if (plaidError) setError(plaidError.display_message ?? plaidError.error_message ?? 'Plaid closed before the bank was linked.')
    setWantOpen(false)
    setPhase((p) => (p === 'opening' ? 'idle' : p))
  }, [])

  const { open, ready, error: linkError } = usePlaidLink({ token, onSuccess, onExit })

  useEffect(() => {
    if (linkError || !wantOpen || !ready || !token) return
    open()
  }, [linkError, open, ready, token, wantOpen])

  const start = useCallback(async () => {
    if (linkError) {
      window.location.reload()
      return
    }
    setError(null)
    setPhase('opening')
    try {
      if (!token) {
        const response = await fetch('/api/plaid/create-link-token', { method: 'POST' })
        const payload = (await response.json().catch(() => ({}))) as { link_token?: string }
        if (!response.ok || !payload.link_token)
          throw new Error("Plaid didn't accept the keys. Check the Client ID, Secret and environment.")
        setToken(payload.link_token)
      }
      setWantOpen(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open Plaid.")
      setPhase('idle')
    }
  }, [linkError, token])

  return { start, phase, error: error ?? linkError?.message ?? null, institution, busy: phase !== 'idle' && phase !== 'linked' }
}
