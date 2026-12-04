'use client'

import { useId, useState, type FormEvent } from 'react'
import type { Report } from '@/lib/planning/engine'
import { dayAdd } from '@/lib/planning/calendar'
import { scenarioSchema, type Plan, type Scenario } from '@/lib/planning/types'
import { shortDate, usd } from '@/lib/ui/format'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { CashCalendar } from './cash-calendar'
import { outlook } from '@/lib/planning/outlook'
import { Fields, readFields, type FieldSpec } from './fields'

type Preset = 'none' | 'buy' | 'late' | 'cut' | 'move' | 'custom'

function note(r: Report, base: Report) {
  if (r.opening === null) return 'Add your checking balance first, then try a change.'
  const o = outlook(r)
  const b = outlook(base)
  const parts: string[] = []
  if (o.negative) parts.push(`Checking goes negative on ${shortDate(o.negative)}.`)
  else if (o.under === 0) parts.push('You stay above the safety buffer the whole time.')
  else parts.push(`You'd sit under the safety buffer for ${o.under} ${o.under === 1 ? 'day' : 'days'}, starting ${shortDate(o.firstUnder!)}.`)
  if (o.under < b.under) parts.push(`That's ${b.under - o.under} fewer ${b.under - o.under === 1 ? 'day' : 'days'} than now.`)
  if (r.allowance !== null && base.allowance !== null && Math.round(r.allowance) !== Math.round(base.allowance))
    parts.push(`Safe to spend before payday: ${usd(r.allowance)} instead of ${usd(base.allowance)}.`)
  return parts.join(' ')
}

/** Read-only what-if scenarios. Nothing here is saved. */
export function ScenarioPanel({ baseline, plan, today }: { baseline: Report; plan: Plan; today: string }) {
  const id = useId()
  const [preset, setPreset] = useState<Preset>('none')
  const [amount, setAmount] = useState('300')
  const [result, setResult] = useState<Report | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const shown = preset === 'none' ? baseline : result

  async function run(scenario: Partial<Scenario>) {
    const parsed = scenarioSchema.safeParse(scenario)
    if (!parsed.success) {
      setError(parsed.error.issues[0].message)
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/planning', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'scenario', scenario: parsed.data }),
      })
      const body = (await res.json().catch(() => ({}))) as { simulated?: Report; error?: string }
      if (!res.ok || !body.simulated) throw new Error(body.error || "Couldn't run that change.")
      setResult(body.simulated)
    } catch (e) {
      setResult(null)
      setError(e instanceof Error ? e.message : "Couldn't run that change.")
    } finally {
      setBusy(false)
    }
  }

  function choose(next: Preset) {
    setPreset(next)
    setResult(null)
    setError('')
    if (next === 'buy') void run({ purchase: Number(amount) || 0, date: dayAdd(today, 1) })
    if (next === 'late') void run({ delay: 5 })
    if (next === 'cut') void run({ reduction: 25 })
    if (next === 'move') void run({ transfer: 200, transferDate: dayAdd(today, 1) })
  }

  const bills = plan.schedules.filter((s) => s.active && s.kind !== 'income')
  const customFields: FieldSpec[] = [
    { key: 'purchase', label: 'One-time purchase', type: 'number' },
    { key: 'date', label: 'Purchase date', type: 'date' },
    { key: 'category', label: 'Purchase category', type: 'category' },
    { key: 'delay', label: 'Paycheck late by (days)', type: 'number' },
    { key: 'bill', label: 'Change a bill', options: [['', 'None'], ...bills.map((s) => [s.id, s.name] as [string, string])] },
    { key: 'billChange', label: 'Bill change (+/−)', type: 'number' },
    { key: 'reduction', label: 'Spend less on everyday items (%)', type: 'number' },
    { key: 'transfer', label: 'Move in from savings', type: 'number' },
    { key: 'transferDate', label: 'Transfer date', type: 'date' },
  ]

  function custom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setPreset('custom')
    setResult(null)
    void run(readFields(e.currentTarget, customFields) as Partial<Scenario>)
  }

  const pills: { id: Preset; label: string }[] = [
    { id: 'none', label: 'No change' },
    { id: 'buy', label: `Spend $${Number(amount) || 0} tomorrow` },
    { id: 'late', label: 'Paycheck 5 days late' },
    { id: 'cut', label: 'Spend 25% less day to day' },
    { id: 'move', label: 'Move $200 from savings' },
  ]
  const o = shown ? outlook(shown) : null
  const base = outlook(baseline)

  return (
    <Card aria-labelledby="wi-h" className="flex flex-col gap-[18px]">
      <div>
        <h2 id="wi-h" className="type-h2 m-0">
          Try a change
        </h2>
        <p className="mt-1.5 mb-0 text-sm text-slate">Nothing here is saved.</p>
      </div>
      <div role="group" aria-label="Scenario" className="flex flex-wrap items-center gap-2">
        {pills.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={preset === p.id}
            onClick={() => choose(p.id)}
            className="min-h-11 cursor-pointer rounded-lg border border-field bg-white px-3.5 text-sm font-medium text-ink hover:border-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
          >
            {p.label}
          </button>
        ))}
        {preset === 'buy' && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run({ purchase: Number(amount) || 0, date: dayAdd(today, 1) })
            }}
          >
            <label htmlFor={id + 'amt'} className="lbl">
              Amount
            </label>
            <Input id={id + 'amt'} type="number" min="0" step="1" value={amount} onChange={(e) => setAmount(e.target.value)} className="min-h-11 w-28" />
            <Button type="submit" size="sm" className="min-h-11">
              Update
            </Button>
          </form>
        )}
      </div>
      <div className="flex flex-wrap items-start gap-8 border-t border-hairline pt-[18px]" aria-live="polite" aria-busy={busy}>
        <div className="flex-[0_1_180px]">
          <div className="lbl">Lowest point</div>
          <div className={cn('num mt-1 text-[2rem] leading-tight font-semibold', o?.low && o.low.balance! < baseline.floor ? 'text-danger' : 'text-gain', busy && 'opacity-40')}>
            {o?.low ? usd(o.low.balance) : '—'}
          </div>
          <div className="lbl mt-0.5">{o?.low ? shortDate(o.low.date) : ' '}</div>
        </div>
        <div className="flex-[0_1_180px]">
          <div className="lbl">Days under buffer</div>
          <div className={cn('num mt-1 text-[2rem] leading-tight font-semibold', busy && 'opacity-40')}>{o ? o.under : '—'}</div>
          <div className="lbl mt-0.5">With no change: {base.under}</div>
        </div>
        <p className="m-0 flex-[1_1_300px] text-base leading-relaxed">
          {busy ? 'Working it out…' : error ? <span className="text-danger">{error}</span> : shown ? note(shown, baseline) : ''}
        </p>
      </div>
      <details className="disclosure border-t border-hairline pt-1">
        <summary>More options</summary>
        <form onSubmit={custom} className="flex flex-col gap-4 pt-2">
          <Fields fields={customFields} values={{ ...scenarioSchema.parse({}), date: dayAdd(today, 1), transferDate: dayAdd(today, 1) }} />
          <div>
            <Button type="submit" variant="primary" disabled={busy}>
              Try it
            </Button>
          </div>
        </form>
      </details>
      {preset !== 'none' && result && (
        <details className="disclosure">
          <summary>Day by day with this change</summary>
          <CashCalendar calendar={result.calendar} floor={result.floor} />
        </details>
      )}
    </Card>
  )
}
