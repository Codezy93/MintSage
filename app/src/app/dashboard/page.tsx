import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import getTransactions from '@/lib/transactions/transactions'
import { verifiedUser } from '@/lib/local/session'
import { planningData } from '@/lib/planning/store'
import { billsBefore, upcoming } from '@/lib/planning/upcoming'
import { requireSetup } from '@/lib/local/setup'
import { summarize, type HomeSummary } from '@/lib/dashboard/summary'
import { inboxRequest } from '@/lib/inbox/server'
import { runTitle } from '@/lib/inbox/title'
import { isRunning, needsDecision, type InboxView, type Run } from '@/lib/inbox/types'
import { StartRescue } from '@/components/inbox/start-rescue'
import { Badge } from '@/components/ui/badge'
import { categoryStyle } from '@/lib/ui/category-style'
import { AutoRefresh } from '@/components/app/auto-refresh'
import { buildLast60Days } from '@/lib/transactions/aggregation'
import { requestForecast } from '@/lib/forecast/server'
import { categoryName, monthName, shortDate, usd } from '@/lib/ui/format'
import { PageBody, PageHero } from '@/components/app/page-hero'
import { LocalTime } from '@/components/app/local-time'
import { SyncButton } from '@/components/home/sync-button'
import { TransactionsCard } from '@/components/home/transactions-card'
import { AskCard } from '@/components/home/ask-card'
import { DailySpendingChart } from '@/components/money/daily-spending-chart'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata: Metadata = { title: 'Home' }

type Forecast = { dates: string[]; values: number[] } | null

export default async function Home() {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  const { prefs, bank } = await requireSetup(owner.id)
  const [{ transactions, ready, updated }, data] = await Promise.all([getTransactions(), planningData(owner.id).catch(() => null)])
  const today = data?.ctx.today ?? new Date().toISOString().slice(0, 10)
  const usdOnly = transactions.filter((t) => t.currency === 'USD')
  const summary = summarize(transactions, data?.plan ?? null, today)

  // Started now, awaited inside Suspense boundaries so the rest of the page streams first.
  const forecast: Promise<Forecast> =
    ready && usdOnly.length
      ? requestForecast(owner.id, {
          currency: 'USD',
          ...buildLast60Days(usdOnly),
        }).then((r) => (r.ok ? { dates: r.output.horizon_dates, values: r.output.forecast } : null))
      : Promise.resolve(null)

  const report = data?.report
  const bills = report?.payday && data ? billsBefore(upcoming(data.plan, today, 60), report.payday) : 0
  const synced = updated ? (
    <>
      Updated <LocalTime iso={updated} />.
    </>
  ) : bank.connected ? (
    'Press Update now to load transactions.'
  ) : null

  const shortBy = report?.opening != null && report.opening < report.floor ? report.floor - report.opening : 0
  let title: React.ReactNode
  let lead: React.ReactNode
  if (shortBy > 0) {
    title = (
      <>
        You&rsquo;re <span className="num">{usd(shortBy)}</span> below your safety buffer
      </>
    )
    lead = (
      <>
        Checking is {usd(report!.opening)}. {synced}
      </>
    )
  } else if (report?.allowance != null && report.payday) {
    title = (
      <>
        <span className="num">{usd(report.allowance)}</span> safe to spend until {shortDate(report.payday)}
      </>
    )
    lead = (
      <>
        After {usd(bills)} in bills. {synced}
      </>
    )
  } else if (transactions.length) {
    title = (
      <>
        <span className="num">{usd(summary.spent)}</span> spent in {monthName(summary.month)}
      </>
    )
    lead = (
      <>
        {report?.historyReady === false && bank.connected ? 'History is still loading. ' : ''}
        {synced}
      </>
    )
  } else {
    title = 'Your first transactions are on the way'
    lead = 'This can take a few minutes.'
  }
  const alerts = inboxRequest(owner.id, 'GET', '0')
    .then((r) => (r.status === 200 ? (r.body as InboxView).runs : null))
    .catch(() => null)

  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="home"
        mood={shortBy > 0 ? 'alert' : 'calm'}
        owner={owner.id}
        title={title}
        lead={lead}
        actions={
          shortBy > 0 ? (
            <StartRescue />
          ) : (
            <>
              {bank.connected && <SyncButton />}
              <Button asChild variant="highlight">
                <Link href="/planning">See what&rsquo;s due</Link>
              </Button>
            </>
          )
        }
      />
      <PageBody>
        {transactions.length > 0 ? (
          <>
            <div className="flex flex-wrap items-start gap-4">
              <AskCard providerId={prefs.provider} model={prefs.model} transactions={usdOnly} forecast={[]} className="flex flex-[999_1_520px] flex-col gap-3.5" />
              <Suspense fallback={<NeedsYouSkeleton />}>
                <NeedsYou alerts={alerts} />
              </Suspense>
            </div>
            <div className="flex flex-wrap gap-4">
              <Card aria-labelledby="trend-h" className="flex-[999_1_560px]">
                <Suspense fallback={<ChartSkeleton />}>
                  <SpendingChart summary={summary} forecast={forecast} />
                </Suspense>
              </Card>
              <CategoryCard summary={summary} />
            </div>
            <div className="flex">
              <TransactionsCard transactions={summary.recent} />
            </div>
          </>
        ) : (
          <EmptyHome bankConnected={bank.connected} />
        )}
      </PageBody>
    </div>
  )
}

async function NeedsYou({ alerts }: { alerts: Promise<Run[] | null> }) {
  const all = await alerts
  // The same suggestion from repeated checks shows once.
  const runs = all ? all.filter(needsDecision).filter((r, i, list) => list.findIndex((x) => runTitle(x) === runTitle(r)) === i) : null
  const working = all?.filter(isRunning) ?? []
  return (
    <Card aria-labelledby="needs-h" className="flex flex-[1_1_300px] flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 id="needs-h" className="type-h2 m-0">
          Needs you
        </h2>
        {runs && runs.length > 0 && <Badge tone="attention">{runs.length}</Badge>}
      </div>
      {working.length > 0 && <AutoRefresh />}
      {working.length > 0 && (
        <Link href="/inbox" className="flex items-center gap-2.5 rounded-lg bg-ink px-3 py-2.5 text-sm text-white no-underline">
          <span aria-hidden className="agent-orb" data-busy />
          <span className="flex-1">
            {working.length} {working.length === 1 ? 'agent' : 'agents'} working
            {working[0].progress?.length ? <span className="block text-xs text-[#cfd8d3]">{working[0].progress.at(-1)!.text}</span> : null}
          </span>
        </Link>
      )}
      {runs === null ? (
        <p className="lbl m-0">Alerts aren&rsquo;t available right now.</p>
      ) : runs.length === 0 ? (
        <p className="m-0 text-base text-slate">Nothing right now.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {runs.slice(0, 3).map((run) => (
            <li key={run.id}>
              <Link href={`/inbox?run=${run.id}`} className="lift block rounded-lg border border-edge px-3 py-2.5 text-sm text-ink no-underline hover:border-mint hover:bg-mint-soft">
                {runTitle(run)}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/inbox" className="lbl mt-auto">
        {runs && runs.length > 3 ? `See all ${runs.length}` : 'All alerts'}
      </Link>
    </Card>
  )
}

function NeedsYouSkeleton() {
  return (
    <Card className="flex flex-[1_1_300px] flex-col gap-3" aria-busy="true">
      <h2 className="type-h2 m-0">Needs you</h2>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </Card>
  )
}

async function SpendingChart({ summary, forecast }: { summary: HomeSummary; forecast: Promise<Forecast> }) {
  const result = await forecast
  return <DailySpendingChart daily={summary.daily} foreignExcluded={summary.foreignExcluded} forecast={result ? result.dates.map((date, i) => ({ date, amount: result.values[i] })) : null} />
}

function ChartSkeleton() {
  return (
    <div aria-busy="true">
      <h2 id="trend-h" className="type-h2 m-0">
        Daily spending
      </h2>
      <Skeleton className="mt-4 aspect-[4/3] sm:aspect-[2/1] lg:aspect-[3/1] w-full" />
    </div>
  )
}

function CategoryCard({ summary }: { summary: HomeSummary }) {
  const max = Math.max(...summary.categories.map((c) => c.amount), summary.otherTotal, 1)
  const name = monthName(summary.month)
  return (
    <Card aria-labelledby="cat-h" className="flex flex-[1_1_300px] flex-col gap-3.5">
      <div className="flex items-baseline justify-between">
        <h2 id="cat-h" className="type-h2 m-0">
          Where it went
        </h2>
        <span className="lbl">{name}</span>
      </div>
      {summary.categories.length === 0 ? (
        <p className="lbl m-0">No spending recorded in {name}.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0 text-sm">
          {summary.categories.map((c) => {
            const over = c.limit !== null && c.amount > c.limit
            const change = c.amount - c.previous
            return (
              <li key={c.category}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="grid size-7 place-items-center rounded-full text-sm" style={{ background: categoryStyle(c.category).color + '1a' }}>
                      {categoryStyle(c.category).emoji}
                    </span>
                    {categoryName(c.category)}
                  </span>
                  <span className="num font-medium">
                    {usd(c.amount)}
                    {c.limit !== null && <span className="lbl font-sans"> of {usd(c.limit)}</span>}
                  </span>
                </div>
                <Progress value={c.amount / max} tone="danger" color={over ? undefined : categoryStyle(c.category).color} className="mt-1.5" />
                {over && (
                  <div className="mt-1 text-sm text-danger">
                    {usd(c.amount - c.limit!)} over budget
                    {c.previous > 0 && change > 0 && ` · ${usd(change)} more than ${monthName(summary.beforeMonth)}`}
                  </div>
                )}
              </li>
            )
          })}
          {summary.otherTotal > 0 && (
            <li>
              <div className="flex justify-between">
                <span>Everything else</span>
                <span className="num font-medium">{usd(summary.otherTotal)}</span>
              </div>
              <Progress value={summary.otherTotal / max} tone="stone" className="mt-1.5" />
            </li>
          )}
        </ul>
      )}
      <p className="lbl mt-auto mb-0">
        Total <span className="num">{usd(summary.spent)}</span> · <Link href="/planning#budgets">Budgets in Plan</Link>
      </p>
    </Card>
  )
}

function EmptyHome({ bankConnected }: { bankConnected: boolean }) {
  return (
    <Card className="flex max-w-2xl flex-col gap-3 p-7">
      <h2 className="type-h2 m-0">Waiting for your first transactions</h2>
      <p className="m-0 text-base text-slate">
        {bankConnected ? 'Your bank is linked. Press Update now above; the first update can take a minute.' : 'The bank connection needs attention. Reconnect it in Settings to bring in transactions.'}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <Button asChild variant="primary">
          <Link href="/settings">Bank settings</Link>
        </Button>
      </div>
    </Card>
  )
}
