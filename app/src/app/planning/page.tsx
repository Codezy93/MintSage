import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/server/session'
import { requireSetup } from '@/lib/server/setup'
import { planningData, recordBaseline, records } from '@/lib/planning/store'
import { spendingChange } from '@/lib/planning/observations'
import { upcoming } from '@/lib/planning/upcoming'
import { distance, monthDistance } from '@/lib/planning/calendar'
import type { Report } from '@/lib/planning/engine'
import { categoryName, longDate, monthYear, shortDate, usd } from '@/lib/ui/format'
import { PageBody, PageHero } from '@/components/app/page-hero'
import { BalanceChart } from '@/components/money/balance-chart'
import { ManagePlan } from '@/components/plan/manage-plan'
import { TABS, type Tab } from '@/components/plan/tabs'
import { PlanSetup } from '@/components/plan/plan-setup'
import { ScenarioPanel } from '@/components/plan/scenario-panel'
import { outlook } from '@/lib/planning/outlook'
import { ReviewPanel } from '@/components/plan/review-panel'
import { SubscriptionsCard } from '@/components/plan/subscriptions-card'
import { StartRescue } from '@/components/inbox/start-rescue'
import { CashCalendar } from '@/components/plan/cash-calendar'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Plan' }

const VIEWS = [
  { id: 'overview', label: 'Overview' },
  { id: 'budgets', label: 'Budgets & goals' },
  { id: 'bills', label: 'Bills & subscriptions' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'whatif', label: 'What if…' },
] as const
type View = (typeof VIEWS)[number]['id']
/** Which editor opens with each view, and which view an old ?edit= link belongs to. */
const EDITOR: Record<View, Tab | null> = {
  overview: null,
  budgets: 'budgets',
  bills: 'schedules',
  accounts: 'accounts',
  whatif: null,
}
const VIEW_FOR: Record<Tab, View> = {
  accounts: 'accounts',
  debts: 'accounts',
  schedules: 'bills',
  budgets: 'budgets',
  goals: 'budgets',
  cushion: 'overview',
}

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ edit?: string; view?: string }> }) {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  await requireSetup(owner.id)
  const params = await searchParams
  const initialTab = TABS.some((t) => t.id === params.edit) ? (params.edit as Tab) : null
  const view: View = VIEWS.find((v) => v.id === params.view)?.id ?? (initialTab ? VIEW_FOR[initialTab] : 'overview')

  let data: Awaited<ReturnType<typeof planningData>>
  try {
    data = await planningData(owner.id)
  } catch {
    return <PlanUnavailable owner={owner.id} />
  }
  // Same side effect as GET /api/planning: keep the daily snapshot and alert queue current.
  await recordBaseline(owner.id, data).catch(() => null)
  const history = await records(owner.id).catch(() => ({
    history: [],
    alerts: [],
  }))
  const { plan, revision, ctx, report: r, subscriptions } = data
  const today = ctx.today
  const changes = spendingChange(ctx.transactions, today)
  const categories = [
    ...new Set(
      ctx.transactions
        .filter((t) => t.currency === 'USD')
        .flatMap((t) => [t.category, t.detailedCategory ?? ''])
        .filter(Boolean),
    ),
  ].sort()
  const accounts = [...ctx.accounts, ...plan.accounts]
  const next30 = upcoming(plan, today, 30)
  const o = outlook(r)
  const firstBill = next30.find((u) => u.amount < 0)

  const steps = {
    balances: r.opening !== null,
    payday: plan.schedules.some((s) => s.kind === 'income'),
    bills: plan.schedules.some((s) => s.kind !== 'income'),
    budgets: plan.budgets.length > 0 || plan.goals.length > 0,
    cushion: plan.floor > 0,
  }

  let title: React.ReactNode
  let lead: React.ReactNode
  if (r.opening === null) {
    title = 'See the next 60 days'
    lead = 'Balances load after the next bank update.'
  } else if (o.shortToday) {
    title = `You're ${usd(o.shortBy)} below your safety buffer`
    lead = o.low && !o.low.today ? `Lowest ${usd(o.low.balance)} on ${shortDate(o.low.date)}.` : `Checking is ${usd(r.opening)} today.`
  } else if (r.crossing && o.low) {
    const beforePayday = r.payday && distance(o.low.date, r.payday) === 1
    title = `Cash dips below your safety buffer on ${shortDate(r.crossing)}`
    lead = `Lowest ${usd(o.low.balance)} on ${shortDate(o.low.date)}${beforePayday ? ', the day before payday' : ''}.`
  } else {
    title = `Cash stays above your safety buffer through ${shortDate(r.calendar.at(-1)?.date ?? today)}`
    lead = o.low ? `Lowest ${usd(o.low.balance)} on ${shortDate(o.low.date)}.` : undefined
  }

  const chartDays = r.calendar.flatMap((d) =>
    d.balance === null
      ? []
      : [
          {
            date: d.date,
            balance: d.balance,
            items: d.items,
            low: d.low,
            high: d.high,
          },
        ],
  )
  const lowestUnder = o.low && o.low.balance! < r.floor

  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="plan"
        mood={o.shortToday || r.crossing ? 'alert' : 'calm'}
        owner={owner.id}
        title={title}
        lead={lead}
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href="?edit=schedules#manage" scroll={false}>
                Add a bill or payday
              </Link>
            </Button>
            {r.crossing ? (
              <StartRescue />
            ) : (
              <Button asChild variant="highlight">
                <Link href="?edit=accounts#manage" scroll={false}>
                  Edit balances
                </Link>
              </Button>
            )}
          </>
        }
      />
      <PageBody>
        <PlanSetup steps={steps} plan={plan} accounts={accounts} revision={revision} />

        <nav aria-label="Plan sections" className="flex gap-1 overflow-x-auto rounded-xl border border-edge bg-white px-2 shadow-[0_1px_2px_rgba(5,6,9,.06)]">
          {VIEWS.map((v) => (
            <Link
              key={v.id}
              href={`?view=${v.id}`}
              scroll={false}
              aria-current={view === v.id ? 'page' : undefined}
              className="-mb-px border-b-2 border-transparent px-3 py-2.5 text-sm font-medium whitespace-nowrap text-slate no-underline hover:text-ink aria-[current=page]:border-mint aria-[current=page]:text-ink"
            >
              {v.label}
            </Link>
          ))}
        </nav>

        {view === 'overview' && (
          <>
            <Card aria-labelledby="cash-h" className="flex flex-col gap-[22px] shadow-[0_1px_2px_rgba(5,6,9,.06)]">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <CardTitle id="cash-h">Checking balance, next 60 days</CardTitle>
              </div>
              <div
                className="grid gap-3"
                style={{
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                }}
              >
                <Tile label="Checking today" value={usd(r.opening)} note={firstBill ? `${firstBill.name} ${usd(-firstBill.amount)} on ${shortDate(firstBill.date)}` : 'Available now'} />
                <Tile
                  danger={!!lowestUnder}
                  label={o.low ? `Lowest point · ${o.low.today ? 'today' : shortDate(o.low.date)}` : 'Lowest point'}
                  value={usd(o.low?.balance ?? null)}
                  note={o.low ? (lowestUnder ? `${usd(r.floor - o.low.balance!)} under buffer` : `${usd(o.low.balance! - r.floor)} above buffer`) : 'Needs a balance'}
                />
                <Tile
                  label={r.payday ? `Safe to spend until ${shortDate(r.payday)}` : 'Safe to spend until payday'}
                  value={usd(r.allowance)}
                  note={r.allowance !== null ? 'After bills' : !r.payday ? 'Add a payday' : 'Needs 60 days of history'}
                />
              </div>
              {chartDays.length ? (
                <BalanceChart days={chartDays} floor={r.floor} label="Projected checking balance, next 60 days" />
              ) : (
                <div className="rounded-lg bg-paper px-5 py-8 text-center">
                  <p className="m-0 text-base">Add your checking balance to see this.</p>
                  <Button asChild variant="primary" className="mt-3">
                    <Link href="?edit=accounts#manage" scroll={false}>
                      Enter balances
                    </Link>
                  </Button>
                </div>
              )}
              {(r.warnings.length > 0 || r.floorRisk !== null) && (
                <details className="disclosure">
                  <summary className="lbl">{r.warnings.length + (r.floorRisk !== null ? 1 : 0)} notes about this estimate</summary>
                  <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-slate">
                    {r.floorRisk !== null && <li>In replays of your recent weeks, cash dipped under the safety buffer {Math.round(r.floorRisk * 100)}% of the time.</li>}
                    {r.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
            </Card>
            <ComingUp rows={next30} />
            <Card className="flex flex-col gap-1">
              <details className="disclosure ">
                <summary>Day by day, next 60 days</summary>
                <CashCalendar calendar={r.calendar} floor={r.floor} />
              </details>
            </Card>
          </>
        )}

        {view === 'whatif' && <ScenarioPanel baseline={r} plan={plan} today={today} />}

        {view === 'budgets' && (
          <>
            <div
              className="grid gap-5"
              style={{
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))',
              }}
            >
              <Budgets report={r} />
              <Goals report={r} today={today} />
            </div>
            <Card className="flex flex-col gap-1">
              <details className="disclosure ">
                <summary>Why did spending change?</summary>
                <div className="pb-3">
                  <WhyChanged changes={changes} historyReady={r.historyReady} />
                </div>
              </details>
              <details className="disclosure border-t border-hairline">
                <summary>
                  Check unusual charges
                  {history.alerts.length ? ` · ${history.alerts.length}` : ''}
                </summary>
                <div className="pb-3">
                  <ReviewPanel alerts={history.alerts} enabled={plan.alerts} revision={revision} />
                </div>
              </details>
            </Card>
          </>
        )}

        {view === 'bills' && (
          <>
            <SubscriptionsCard detected={subscriptions} plan={plan} revision={revision} />
            <ComingUp rows={next30} />
            {r.commitments.length > 0 && (
              <Card className="flex flex-col gap-1">
                {r.commitments.length > 0 && (
                  <details className="disclosure border-t border-hairline">
                    <summary>Already in your plan · {usd(r.commitments.reduce((s, c) => s + c.monthly, 0))} a month</summary>
                    <ul className="m-0 list-none p-0 pb-3">
                      {r.commitments.map((c) => (
                        <li key={c.id} className="flex flex-wrap gap-3 border-b border-hairline py-2 text-sm">
                          <span className="flex-1">{c.name}</span>
                          <span className="num">{usd(c.monthly)} a month</span>
                          <span className="lbl">
                            Last charge {c.last === null ? 'not found' : usd(c.last)}
                            {c.change ? ` · ${c.change > 0 ? 'up' : 'down'} ${usd(Math.abs(c.change))}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            )}
          </>
        )}

        {view === 'accounts' && (
          <>
            <OwnOwe report={r} debts={plan.debts.map((d) => d.accountId).concat(ctx.debts.map((d) => d.accountId))} aprs={new Map([...ctx.debts, ...plan.debts].map((d) => [d.accountId, d.apr]))} />
            {(r.debts.length > 0 || history.history.length > 0) && (
              <Card className="flex flex-col gap-1">
                {r.debts.length > 0 && (
                  <details className="disclosure border-t border-hairline">
                    <summary>Paying off debt</summary>
                    <ul className="m-0 list-none p-0 pb-3">
                      {r.debts.map((d) => (
                        <li key={d.id} className="flex flex-col gap-1 border-b border-hairline py-2.5 text-sm">
                          <span className="font-medium">
                            {d.name} · {usd(d.balance)} owed
                            {d.apr !== null ? ` at ${d.apr}%` : ''}
                          </span>
                          <span className="lbl">
                            Minimum only: {d.standard ? `${d.standard.months} months, ${usd(d.standard.interest)} interest` : 'can’t tell from the terms entered'}.
                            {d.extra > 0 && ` With ${usd(d.extra)} extra a month: ${d.accelerated ? `${d.accelerated.months} months, ${usd(d.accelerated.interest)} interest` : 'can’t tell'}.`}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="lbl mt-0">Assumes a fixed rate, monthly interest, the fee you entered and no new borrowing.</p>
                  </details>
                )}
                {history.history.length > 0 && (
                  <details className="disclosure border-t border-hairline">
                    <summary>Net worth history</summary>
                    <ul className="m-0 list-none p-0 pb-3">
                      {history.history.slice(0, 30).map((h) => (
                        <li key={h.day} className="flex flex-wrap gap-3 border-b border-hairline py-2 text-sm">
                          <span className="num lbl w-24">{shortDate(h.day)}</span>
                          <span className="num flex-1">{usd(h.net)}</span>
                          {h.missing.length > 0 && <span className="lbl">Leaves out {h.missing.join(', ')}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            )}
          </>
        )}

        <ManagePlan
          key={(initialTab ?? 'none') + view}
          plan={plan}
          revision={revision}
          linked={{
            accounts: ctx.accounts,
            debts: ctx.debts,
            suggestions: ctx.suggestions,
          }}
          today={today}
          categories={categories}
          initialTab={initialTab ?? EDITOR[view]}
          open={initialTab !== null}
        />
        <p className="lbl m-0">Plan updated {longDate(r.asOf)}.</p>
      </PageBody>
    </div>
  )
}

function WhyChanged({ changes, historyReady }: { changes: ReturnType<typeof spendingChange>; historyReady: boolean }) {
  if (changes.length === 0) return <p className="m-0 text-sm">Nothing to compare yet.</p>
  return (
    <>
      <p className="lbl mt-0">
        Last 28 days vs the 28 before.
        {historyReady ? '' : ' History is incomplete.'}
      </p>
      <ul className="m-0 list-none p-0">
        {changes.slice(0, 6).map((c) => (
          <li key={c.category} className="flex items-center gap-3 border-b border-hairline py-2.5 text-sm last:border-0">
            <span className="flex-1">{categoryName(c.category)}</span>
            <span className="num lbl">
              {usd(c.previous)} → {usd(c.recent)}
            </span>
            <span className={cn('num w-20 text-right font-medium', c.change > 0 ? 'text-danger' : c.change < 0 ? 'text-gain' : 'text-slate')}>
              {c.change > 0 ? '+' : c.change < 0 ? '−' : ''}
              {usd(Math.abs(c.change))}
            </span>
          </li>
        ))}
      </ul>
    </>
  )
}

function Tile({ label, value, note, danger }: { label: string; value: string; note: string; danger?: boolean }) {
  return (
    <div className={cn('rounded-lg px-4 py-3.5', danger ? 'bg-danger-soft' : 'bg-paper')}>
      <div className={cn('lbl', danger && 'text-danger')}>{label}</div>
      <div className={cn('num mt-1.5 text-[2rem] leading-tight font-semibold', danger && 'text-danger')}>{value}</div>
      <div className={cn('mt-0.5 text-sm', danger ? 'text-danger' : 'text-slate')}>{note}</div>
    </div>
  )
}

function ComingUp({ rows }: { rows: ReturnType<typeof upcoming> }) {
  return (
    <Card aria-labelledby="bills-h">
      <div className="mb-1.5 flex items-baseline justify-between">
        <CardTitle id="bills-h">Coming up</CardTitle>
        <span className="lbl">Next 30 days</span>
      </div>
      {rows.length === 0 ? (
        <p className="m-0 py-2 text-sm">
          No bills or paydays yet.{' '}
          <Link href="?edit=schedules#manage" scroll={false}>
            Add one
          </Link>
        </p>
      ) : (
        rows.slice(0, 8).map((u, i) => (
          <div key={u.id + u.date} className={cn('flex items-center gap-3 py-2.5 text-sm', i < Math.min(rows.length, 8) - 1 && 'border-b border-hairline')}>
            <span className="num lbl w-[52px]">{shortDate(u.date)}</span>
            <span className="flex-1">{u.name}</span>
            <span className={cn('num w-[84px] text-right', u.amount > 0 ? 'font-semibold text-gain' : 'font-medium')}>
              {u.amount > 0 ? '+' : '−'}
              {usd(Math.abs(u.amount))}
            </span>
          </div>
        ))
      )}
      {rows.length > 8 && <p className="lbl mt-2 mb-0">And {rows.length - 8} more in the day-by-day view below.</p>}
    </Card>
  )
}

function Budgets({ report }: { report: Report }) {
  return (
    <Card id="budgets" aria-labelledby="bud-h" className="flex scroll-mt-4 flex-col gap-[18px]">
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle id="bud-h">Budgets</CardTitle>
        <Link href="/inbox" className="text-sm font-medium">
          Ask for a suggestion
        </Link>
      </div>
      {report.budgets.length === 0 && (
        <p className="m-0 text-sm">
          No budgets yet.{' '}
          <Link href="?edit=budgets#manage" scroll={false}>
            Add one
          </Link>
        </p>
      )}
      {report.budgets.map((b) => {
        const over = b.actual > b.limit
        return (
          <div key={b.id}>
            <div className="mb-2 flex justify-between gap-3 text-sm">
              <span>{categoryName(b.category) + (b.detail ? ' · ' + categoryName(b.detail) : '')}</span>
              <span className="num">
                <b className={over ? 'text-danger' : undefined}>{usd(b.actual)}</b>{' '}
                <span className="lbl font-sans">
                  of {usd(b.limit)}
                  {over && ` · ${usd(b.actual - b.limit)} over`}
                </span>
              </span>
            </div>
            <Progress value={b.limit ? b.actual / b.limit : 1} tone={over ? 'danger' : 'mint'} />
            {!over && b.over && <div className="mt-1.5 text-sm text-danger">On pace for {usd(b.projected)} by month end</div>}
          </div>
        )
      })}
    </Card>
  )
}

function Goals({ report, today }: { report: Report; today: string }) {
  return (
    <Card aria-labelledby="goal-h" className="flex flex-col gap-[18px]">
      <CardTitle id="goal-h">Goals</CardTitle>
      {report.goals.length === 0 && <p className="m-0 text-sm">No savings goals yet.</p>}
      {report.goals.map((g) => {
        const months = Math.max(1, monthDistance(today, g.deadline))
        const needed = Math.max(0, (g.target - g.saved) / months)
        return (
          <div key={g.id}>
            <div className="mb-2 flex justify-between gap-3 text-sm">
              <span>{g.name}</span>
              <span className="num">
                <b>{usd(g.saved)}</b> <span className="lbl font-sans">of {usd(g.target)}</span>
              </span>
            </div>
            <Progress value={g.progress} tone="ink" />
            <div className={cn('mt-2 text-sm', g.onTime === false ? 'text-danger' : 'text-slate')}>
              {g.progress >= 1
                ? 'Reached'
                : g.onTime && g.completion
                  ? `On track for ${monthYear(g.completion)} at ${usd(g.contribution)} a month`
                  : `Needs ${usd(needed)} a month to reach it by ${monthYear(g.deadline)}`}
            </div>
          </div>
        )
      })}
      <Button asChild className="self-start">
        <Link href="?edit=goals#manage" scroll={false}>
          Add a goal
        </Link>
      </Button>
    </Card>
  )
}

function OwnOwe({ report, debts, aprs }: { report: Report; debts: string[]; aprs: Map<string, number | null> }) {
  const usdRows = report.holdings.valuations.filter((a) => a.currency === 'USD' && a.current !== null)
  const own = usdRows.filter((a) => a.kind !== 'debt').reduce((s, a) => s + a.current!, 0)
  const owe = usdRows.filter((a) => a.kind === 'debt').reduce((s, a) => s + a.current!, 0)
  const hasDebt = report.holdings.valuations.some((a) => a.kind === 'debt')
  return (
    <Card aria-labelledby="own-h" className="flex flex-col gap-3">
      <CardTitle id="own-h">What you own and owe</CardTitle>
      <div className="flex flex-wrap gap-3">
        <div className="flex-[1_1_120px] rounded-lg bg-paper px-4 py-3.5">
          <div className="lbl">Own</div>
          <div className="num text-2xl font-semibold">{usd(own)}</div>
        </div>
        <div className="flex-[1_1_120px] rounded-lg bg-paper px-4 py-3.5">
          <div className="lbl">Owe</div>
          <div className="num text-2xl font-semibold">{usd(owe)}</div>
        </div>
      </div>
      {report.holdings.valuations.map((a) => {
        const apr = aprs.get(a.id)
        return (
          <div key={a.id} className="flex items-center gap-3 border-b border-hairline py-2.5 text-sm">
            <span className="flex-1">
              {a.name} · {a.source === 'plaid' ? 'linked' : 'entered by you'}
              {a.kind === 'debt' && apr != null ? ` · ${apr}% interest` : ''}
              {a.kind === 'debt' && !debts.includes(a.id) ? ' · no payment plan' : ''}
            </span>
            <span className="num font-medium">
              {a.current === null ? '—' : a.currency !== 'USD' ? `${a.current.toLocaleString('en-US')} ${a.currency ?? ''}` : usd(a.kind === 'debt' ? -a.current : a.current)}
            </span>
          </div>
        )
      })}
      {report.holdings.missing.length > 0 && <p className="lbl m-0">Left out of the totals: {report.holdings.missing.join(', ')}.</p>}
      {!hasDebt && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-danger">
          <span className="flex-[1_1_200px]">No debts entered yet, so Owe may be low.</span>
          <Button asChild size="sm">
            <Link href="?edit=accounts#manage" scroll={false}>
              Add a debt
            </Link>
          </Button>
        </div>
      )}
    </Card>
  )
}

function PlanUnavailable({ owner }: { owner: string }) {
  return (
    <div className="flex min-h-screen flex-col">
      <PageHero current="plan" owner={owner} title="Plan isn’t available" lead="MintSage couldn’t read your saved plan. Check that MintSage is still running, then reload." />
      <PageBody>
        <Card className="max-w-xl p-7">
          <p className="m-0 text-base">If this keeps happening, restart MintSage from the terminal. Your saved plan isn&rsquo;t changed.</p>
        </Card>
      </PageBody>
    </div>
  )
}
