'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState, useTransition } from 'react'
import type { Plan } from '@/lib/planning/types'

/** Posts to /api/planning and re-renders the server page after a change. */
export function usePlanActions(revision: number) {
  const router = useRouter()
  const [sending, setSending] = useState(false)
  const [refreshing, startRefresh] = useTransition()
  const [error, setError] = useState('')

  const act = useCallback(
    async (payload: unknown): Promise<boolean> => {
      setSending(true)
      setError('')
      try {
        const res = await fetch('/api/planning', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        if (!res.ok) throw new Error(body.error || "Couldn't update the plan.")
        startRefresh(() => router.refresh())
        return true
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't update the plan.")
        return false
      } finally {
        setSending(false)
      }
    },
    [router]
  )

  const save = useCallback((plan: Plan) => act({ action: 'save', revision, plan }), [act, revision])
  return { act, save, busy: sending || refreshing, error, clearError: () => setError('') }
}
