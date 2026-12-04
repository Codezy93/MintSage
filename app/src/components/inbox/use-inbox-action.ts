'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState, useTransition } from 'react'

export function useInboxAction() {
  const router = useRouter()
  const [sending, setSending] = useState(false)
  const [refreshing, startRefresh] = useTransition()
  const [error, setError] = useState('')
  const send = useCallback(
    async (payload: object) => {
      setSending(true)
      setError('')
      try {
        const res = await fetch('/api/inbox', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'That didn’t work. Try again.')
        startRefresh(() => router.refresh())
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
        return false
      } finally {
        setSending(false)
      }
    },
    [router]
  )
  return { send, busy: sending || refreshing, error }
}
