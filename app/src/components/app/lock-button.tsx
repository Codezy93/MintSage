'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'

export function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  )
}

export function LockButton() {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')
  async function lock() {
    setState('busy')
    try {
      const response = await fetch('/api/account/session', { method: 'DELETE' })
      if (!response.ok) throw new Error()
      window.location.replace('/login')
    } catch {
      setState('error')
    }
  }
  return (
    <span className="flex flex-col items-end">
      <Button variant="ghost" onClick={lock} aria-busy={state === 'busy'}>
        <LockIcon />
        Sign out
      </Button>
      {state === 'error' && (
        <span role="alert" className="mt-1 text-sm text-lemon">
          Couldn&rsquo;t sign out. Try again.
        </span>
      )}
    </span>
  )
}
