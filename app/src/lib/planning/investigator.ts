import 'server-only'
import { generate } from '@/lib/server/service'
import { z } from 'zod'
import { database } from '@/lib/server/database'
import { loadPlan } from './store'
import { calculate } from './engine'
import { anomalyCandidates } from './observations'
import { readContext } from './provider'

// The specialist can select candidates. Only deterministic evidence is displayed.
export async function investigate(owner: string) {
  const { plan } = await loadPlan(owner)
  if (!plan.alerts) return 0
  const sql = database()
  const pending = await sql`select event_key,evidence from finance_events where owner_id=${owner}
    and destination='anomaly-investigator' and status='pending' order by created_at limit 20`
  if (!pending.length) return 0
  const ctx = await readContext(owner)
  const report = calculate(plan, ctx)
  const flags = new Map(
    anomalyCandidates(
      ctx.transactions.filter((t) => t.currency === 'USD'),
      new Set(report.matched)
    ).map((f) => [f.key, f])
  )
  const source = new Map(ctx.transactions.map((tx) => [tx.id, tx]))
  const candidates = pending.map((row, index) => {
    const f = flags.get(row.event_key)
    if (!f) return { index, signal: null, observations: [] }
    return {
      index,
      signal: f.kind,
      observations: f.sources.flatMap((id) => {
        const t = source.get(id)
        return t ? [{ date: t.date, amount: t.amount }] : []
      }),
    }
  })
  const answer = await generate('Review these indexed USD spending signals. Select items with sufficient evidence for human review. Return JSON {"indices":[integer,...]}. Never decide fraud. ' + JSON.stringify(candidates), true)
  const decision = z
    .object({
      indices: z.array(
        z
          .number()
          .int()
          .min(0)
          .max(candidates.length - 1)
      ),
    })
    .parse(JSON.parse(answer))
  for (const [index, row] of pending.entries()) {
    const show =
      decision.indices.includes(index) &&
      candidates[index].observations.length >= 2
    await sql`update finance_events set status=${show ? 'reviewed' : 'dismissed'},
      evidence=${JSON.stringify(flags.get(row.event_key) ?? row.evidence)}::text::jsonb
      where owner_id=${owner} and event_key=${row.event_key} and status='pending'`
  }
  return pending.length
}
