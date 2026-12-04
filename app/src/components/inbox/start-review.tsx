'use client'

import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { StartRescue } from './start-rescue'
import { useInboxAction } from './use-inbox-action'

/** The checks "Check now" runs. Each finishes in the background and lands in the list. */
const CHECKS = ['cash', 'recurring', 'anomaly', 'reconciliation', 'budget']

/** One button for every routine check, plus "Can I afford…?" and, when cash is short, a fix. */
export function StartReview({ disabled, short }: { disabled?: boolean; short?: boolean }) {
  const id = useId()
  const { send, busy, error } = useInboxAction()
  const [asking, setAsking] = useState(false)
  const [started, setStarted] = useState('')

  async function checkAll() {
    for (const topic of CHECKS) if (!(await send({ action: 'start', id: crypto.randomUUID(), topic }))) return
    setStarted('Checking… results appear below in a minute or two.')
  }

  async function afford(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const amount = Number(new FormData(e.currentTarget).get('purchase'))
    if (amount > 0 && (await send({ action: 'start', id: crypto.randomUUID(), topic: 'scenario', scenario: { purchase: amount } }))) {
      setAsking(false)
      setStarted('Checking… the answer appears below.')
    }
  }

  return (
    <div className="fade-rise fade-rise-2 flex w-full flex-col gap-3">
      <div className="flex flex-wrap gap-2.5">
        {short && <StartRescue />}
        <Button variant={short ? 'ghost' : 'highlight'} onClick={checkAll} disabled={busy || disabled} aria-busy={busy}>
          {busy ? 'Starting…' : 'Check now'}
        </Button>
        <Button variant="ghost" onClick={() => setAsking((v) => !v)} aria-expanded={asking} disabled={disabled}>
          Can I afford…?
        </Button>
      </div>
      {asking && (
        <form onSubmit={afford} className="flex flex-wrap items-end gap-2">
          <label htmlFor={id} className="sr-only">
            Purchase amount
          </label>
          <input id={id} name="purchase" type="number" min="0.01" step="0.01" required autoFocus placeholder="$ amount" className="min-h-11 w-40 rounded-lg border border-field bg-white px-3 text-base text-ink" />
          <Button type="submit" variant="highlight" disabled={busy}>
            Check
          </Button>
        </form>
      )}
      <p role="status" className="m-0 min-h-5 text-sm text-paper">
        {error ? <span className="text-lemon">{error}</span> : started}
      </p>
    </div>
  )
}
