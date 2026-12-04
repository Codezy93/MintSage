'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const DOCKER_COMMAND = `docker compose exec web sh -c 'sed -n "s/^MINTSAGE_UNLOCK_TOKEN=//p" /run/mintsage/identity/session.env'`

export function UnlockForm() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const code = String(new FormData(event.currentTarget).get('code') ?? '').trim()
    if (!code) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/local/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
      if (response.ok) window.location.replace('/')
      else setError("That code didn't match. If MintSage restarted, it printed a new one.")
    } catch {
      setError("Can't reach MintSage. Check that it's still running, then try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={unlock} className="flex flex-col gap-3.5 rounded-xl bg-white p-6 text-ink">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="code" className="text-sm font-medium">
          Unlock code
        </label>
        <input
          id="code"
          name="code"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!error}
          aria-describedby={error ? 'code-err' : undefined}
          className={cn(
            'min-h-12 rounded-lg border px-3.5 font-mono text-base tracking-[.06em] text-ink',
            error ? 'border-danger' : 'border-field'
          )}
        />
        {error && (
          <p id="code-err" role="alert" className="m-0 text-sm leading-snug text-danger">
            {error}
          </p>
        )}
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={busy} aria-busy={busy}>
        {busy ? 'Unlocking…' : 'Unlock'}
      </Button>
      <p className="m-0 text-sm text-slate">Stays unlocked in this browser until you press Lock.</p>
    </form>
  )
}

export function CodeHelp() {
  return (
    <section aria-labelledby="where-h" className="flex flex-col gap-2.5">
      <h2 id="where-h" className="type-h2 m-0">
        Where&rsquo;s my code?
      </h2>
      <div className="flex flex-col gap-2 rounded-xl bg-white px-5 pt-4 pb-5 text-sm leading-normal text-ink">
        <span>From the MintSage folder, run this and copy the code it shows:</span>
        <code className="block overflow-x-auto whitespace-pre rounded-md bg-paper px-3 py-2.5">{DOCKER_COMMAND}</code>
        <span className="text-slate">The code stays the same until you remove the identity volume.</span>
      </div>
    </section>
  )
}
