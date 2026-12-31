import 'server-only'
import { database } from '@/lib/server/database'
import { dayAdd } from './calendar'
import { calculate } from './engine'
import { anomalyCandidates } from './observations'
import { readContext } from './provider'
import { detectSubscriptions, newSubscriptions } from './subscriptions'
import { planSchema, type Finding, type Plan, type Scenario } from './types'

export async function loadPlan(owner: string) {
  const [row] = await database()`select settings,revision from finance_plans where owner_id=${owner}`
  return {
    plan: planSchema.parse(row?.settings ?? {}),
    revision: Number(row?.revision ?? 0),
  }
}
export async function savePlan(owner: string, revision: number, plan: Plan) {
  const sql = database()
  const settings = JSON.stringify(plan)
  const rows = revision === 0
    ? await sql`insert into finance_plans(owner_id,revision,settings) values(${owner},1,${settings}::text::jsonb)
        on conflict do nothing returning revision`
    : await sql`update finance_plans set revision=revision+1,settings=${settings}::text::jsonb
        where owner_id=${owner} and revision=${revision} returning revision`
  return rows.length === 1
}
export async function planningData(owner: string, scenario?: Scenario) {
  const [{ plan, revision }, ctx] = await Promise.all([
    loadPlan(owner),
    readContext(owner),
  ])
  // Repeating charges found in the ledger become suggestions in Plan and feed the recurring view.
  const subscriptions = newSubscriptions(detectSubscriptions(ctx.transactions, ctx.today), plan)
  ctx.suggestions = [...ctx.suggestions, ...subscriptions.map(({ id, name, accountId, kind, amount, date, frequency, category, detail, merchant, active }) => ({ id, name, accountId, kind, amount, date, frequency, category, detail, merchant, active }))]
  const report = calculate(plan, ctx, scenario)
  return { plan, revision, ctx, report, subscriptions }
}
export async function recordBaseline(
  owner: string,
  data: Awaited<ReturnType<typeof planningData>>
) {
  const { plan, ctx, report } = data,
    sql = database()
  if (
    report.holdings.valuations.length &&
    !ctx.issues.some((v) => v.startsWith('Linked balances unavailable'))
  ) {
    await sql`insert into finance_snapshots(owner_id, day, inventory, recorded_at)
      values(${owner},${ctx.today},${JSON.stringify(report.holdings)}::text::jsonb,now())
      on conflict(owner_id,day) do update set inventory=excluded.inventory,recorded_at=excluded.recorded_at`
  }
  const events: {owner_id: string, event_key: string, destination: string, evidence: unknown}[] = []
  if (
    report.crossing &&
    !report.warnings.some(
      (v) => v.startsWith('Missing payment') || v.startsWith('No settlement')
    )
  )
    events.push({
      owner_id: owner,
      event_key: `floor:${plan.floor}:${report.crossing}`,
      destination: 'cash-flow-analyst',
      evidence: {
        date: report.crossing,
        floor: plan.floor,
        asOf: ctx.today,
        includesVariableSpending: ctx.historyReady,
      },
    })
  if (plan.alerts)
    for (const flag of anomalyCandidates(
      ctx.transactions.filter((t) => t.currency === 'USD'),
      new Set(report.matched),
      dayAdd(ctx.today, -59)
    ))
      events.push({
        owner_id: owner,
        event_key: flag.key,
        destination: 'anomaly-investigator',
        evidence: flag,
      })
  if (events.length) {
    await sql.begin(async tx => {
      for (const event of events) {
        await tx`insert into finance_events(owner_id,event_key,destination,evidence)
          values(${owner},${event.event_key},${event.destination},${JSON.stringify(event.evidence)}::text::jsonb)
          on conflict(owner_id,event_key) do nothing`
      }
    })
  }
}
export async function records(owner: string) {
  const sql = database()
  const [history, alerts] = await Promise.all([
    sql`select day,inventory from finance_snapshots where owner_id=${owner} order by day desc limit 365`,
    sql`select evidence from finance_events where owner_id=${owner} and destination='anomaly-investigator'
      and status='reviewed' order by created_at desc limit 100`,
  ])
  return {
    history: history.map((r) => ({
      day: String(r.day),
      net: r.inventory.knownNet as number | null,
      missing: r.inventory.missing as string[],
      valuations: r.inventory.valuations as ReturnType<
        typeof calculate
      >['holdings']['valuations'],
    })),
    alerts: alerts.map((r) => r.evidence as Finding),
  }
}
