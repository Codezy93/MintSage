'use client'

import type { DetectedSubscription } from '@/lib/planning/subscriptions'
import { planSchema, type Plan } from '@/lib/planning/types'
import { shortDate, usd, usdCents } from '@/lib/ui/format'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { usePlanActions } from './use-plan-actions'

const EVERY: Record<string, string> = { weekly: 'weekly', biweekly: 'every 2 weeks', monthly: 'monthly', yearly: 'yearly' }

/** Subscriptions found in bank activity, with one click to confirm them as plan schedules. */
export function SubscriptionsCard({ detected, plan, revision }: { detected: DetectedSubscription[]; plan: Plan; revision: number }) {
  const { save, busy, error } = usePlanActions(revision)
  const toSchedule = (d: DetectedSubscription) => ({
    id: crypto.randomUUID(), name: d.name, accountId: d.accountId, kind: 'subscription' as const, amount: d.amount,
    date: d.date, frequency: d.frequency, category: d.category, detail: d.detail, merchant: d.merchant, active: true,
  })
  const add = (rows: DetectedSubscription[]) => {
    const next = planSchema.safeParse({ ...plan, schedules: [...plan.schedules, ...rows.map(toSchedule)] })
    if (next.success) void save(next.data)
  }
  const monthly = detected.reduce((s, d) => s + d.monthly, 0)
  const row = (d: DetectedSubscription) => (
    <li key={d.id} className="flex flex-wrap items-center gap-3 border-b border-hairline py-2.5 text-sm">
      <span className="min-w-0 flex-[1_1_240px]">
        <span className="font-medium">{d.name}</span>
        <span className="lbl block">
          {usdCents(d.amount)} {EVERY[d.frequency]} · next {shortDate(d.date)}
        </span>
      </span>
      <Button size="sm" onClick={() => add([d])} disabled={busy}>
        Add
      </Button>
    </li>
  )
  return (
    <section aria-labelledby="subs-h">
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <CardTitle id="subs-h">Subscriptions</CardTitle>
          <span className="lbl">
            about {usd(monthly)}/mo
          </span>
        </div>
        {detected.length === 0 ? (
          <p className="lbl m-0">None found yet.</p>
        ) : (
          <>
            <ul className="m-0 list-none p-0">{detected.slice(0, 3).map(row)}</ul>
            {detected.length > 3 && (
              <details className="disclosure">
                <summary>Show {detected.length - 3} more</summary>
                <ul className="m-0 list-none p-0">{detected.slice(3).map(row)}</ul>
              </details>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="sm" onClick={() => add(detected)} disabled={busy} aria-busy={busy}>
                Add all
              </Button>
            </div>
          </>
        )}
        {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
      </Card>
    </section>
  )
}
