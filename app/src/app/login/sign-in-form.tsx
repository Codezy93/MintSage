'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function SignInForm() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    if (!password) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/account/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password }),
      })
      if (response.ok) window.location.replace('/')
      else setError("Sign-in failed. Check your email and password.")
    } catch {
      setError("Can't reach MintSage. Check that it's still running, then try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={signIn} className="flex flex-col gap-3.5 rounded-xl bg-white p-6 text-ink">
      <label className="flex flex-col gap-1.5 text-sm font-medium">Email
        <input className="min-h-12 rounded-lg border border-field px-3.5 text-base" name="email" type="email" autoComplete="username" required />
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={!!error}
          aria-describedby={error ? 'password-err' : undefined}
          className={cn(
            'min-h-12 rounded-lg border px-3.5 text-base text-ink',
            error ? 'border-danger' : 'border-field'
          )}
        />
        {error && (
          <p id="password-err" role="alert" className="m-0 text-sm leading-snug text-danger">
            {error}
          </p>
        )}
      </div>
      <Button type="submit" variant="primary" size="lg" disabled={busy} aria-busy={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
      <p className="m-0 text-sm text-slate">Sign in again when your session expires.</p>
    </form>
  )
}
