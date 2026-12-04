import { countsAsSpending, type TransactionRecord } from '@/types/transactions'
import { dayAdd } from '@/lib/planning/calendar'
import type { Plan } from '@/lib/planning/types'

export interface CategoryRow {
  category: string
  amount: number
  limit: number | null
  previous: number
}

export interface DailyPoint {
  date: string
  amount: number
  count: number
}

export interface HomeSummary {
  /** Month the overview describes: last month during the first week, otherwise this month. */
  month: string
  complete: boolean
  spent: number
  /** Comparison: the whole previous month, or the same days of it when `month` is in progress. */
  spentBefore: number
  beforeMonth: string
  budgetTotal: number | null
  income: number
  paydays: string[]
  categories: CategoryRow[]
  otherTotal: number
  daily: DailyPoint[]
  recent: TransactionRecord[]
  foreignExcluded: number
}

const sumSpending = (rows: TransactionRecord[]) => rows.filter(countsAsSpending).reduce((s, t) => s + t.amount, 0)

function previousMonth(month: string) {
  const d = new Date(month + '-01T00:00:00Z')
  d.setUTCMonth(d.getUTCMonth() - 1)
  return d.toISOString().slice(0, 7)
}

export function summarize(all: TransactionRecord[], plan: Plan | null, today: string): HomeSummary {
  const usd = all.filter((t) => t.currency === 'USD')
  const day = Number(today.slice(8, 10))
  const complete = day <= 7
  const month = complete ? previousMonth(today.slice(0, 7)) : today.slice(0, 7)
  const beforeMonth = previousMonth(month)
  const inMonth = usd.filter((t) => t.date.startsWith(month))
  const inBefore = usd.filter(
    (t) => t.date.startsWith(beforeMonth) && (complete || Number(t.date.slice(8, 10)) <= day)
  )

  const income = inMonth.filter((t) => !t.pending && t.kind === 'income' && t.amount < 0)
  const byCategory = new Map<string, number>()
  for (const t of inMonth.filter(countsAsSpending)) byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + t.amount)
  const before = new Map<string, number>()
  for (const t of inBefore.filter(countsAsSpending)) before.set(t.category, (before.get(t.category) ?? 0) + t.amount)
  const ranked = [...byCategory.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  const limitFor = (category: string) => {
    const matches = plan?.budgets.filter((b) => b.category === category && !b.detail) ?? []
    return matches.length ? matches.reduce((s, b) => s + b.limit, 0) : null
  }
  const categories = ranked.slice(0, 4).map(([category, amount]) => ({
    category,
    amount,
    limit: limitFor(category),
    previous: before.get(category) ?? 0,
  }))
  const otherTotal = ranked.slice(4).reduce((s, [, v]) => s + v, 0)

  const daily: DailyPoint[] = []
  const index = new Map<string, DailyPoint>()
  for (let offset = 89; offset >= 0; offset--) {
    const point = { date: dayAdd(today, -offset), amount: 0, count: 0 }
    daily.push(point)
    index.set(point.date, point)
  }
  for (const t of usd.filter(countsAsSpending)) {
    const point = index.get(t.date)
    if (!point) continue
    point.amount = Math.round((point.amount + t.amount) * 100) / 100
    point.count++
  }

  const since = dayAdd(today, -13)
  const recent = all.filter((t) => t.date >= since && t.date <= today).sort((a, b) => b.date.localeCompare(a.date))
  const foreignExcluded = all.filter(
    (t) => t.currency !== 'USD' && t.date >= daily[0].date && countsAsSpending(t)
  ).length

  return {
    month,
    complete,
    spent: sumSpending(inMonth),
    spentBefore: sumSpending(inBefore),
    beforeMonth,
    budgetTotal: plan?.budgets.length ? plan.budgets.reduce((s, b) => s + b.limit, 0) : null,
    income: income.reduce((s, t) => s - t.amount, 0),
    paydays: [...new Set(income.filter((t) => -t.amount >= 100).map((t) => t.date))].sort(),
    categories,
    otherTotal,
    daily,
    recent,
    foreignExcluded,
  }
}
