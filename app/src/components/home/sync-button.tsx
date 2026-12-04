'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { RefreshIcon } from '@/components/app/icons'
import { post } from '@/components/settings/api'
import { Button } from '@/components/ui/button'

/** Fetches new bank activity, then re-renders the page on the server. */
export function SyncButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [refreshing, startRefresh] = useTransition()
  const [error, setError] = useState('')
  const working = busy || refreshing

  async function sync() {
    if (working) return
    setBusy(true)
    setError('')
    const result = await post('sync')
    setBusy(false)
    if (!result.ok) setError(result.error)
    else startRefresh(() => router.refresh())
  }

  return (
    <span className="flex flex-col items-start gap-1">
      <Button variant="ghost" onClick={sync} aria-busy={working}>
        <RefreshIcon />
        {working ? 'Updating…' : 'Update now'}
      </Button>
      {error && (
        <span role="alert" className="text-sm text-lemon">
          {error}
        </span>
      )}
    </span>
  )
}
