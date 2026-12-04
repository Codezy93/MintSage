'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Button } from '@/components/ui/button'

/** Queues the cash-rescue planner and opens the Inbox, where the plan arrives for approval. */
export function StartRescue() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function start() {
    setBusy(true)
    setError('')
    const res = await fetch('/api/inbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start', id: crypto.randomUUID(), topic: 'rescue' }),
    }).catch(() => null)
    setBusy(false)
    if (res?.ok) router.push('/inbox')
    else setError('Couldn’t start. Try again in a minute.')
  }
  return (
    <span className="flex flex-col items-start gap-1">
      <Button variant="highlight" onClick={start} disabled={busy} aria-busy={busy}>
        {busy ? 'Starting…' : 'Help me fix this'}
      </Button>
      {error && <span role="alert" className="rounded bg-ink px-2 py-1 text-sm text-lemon">{error}</span>}
    </span>
  )
}
