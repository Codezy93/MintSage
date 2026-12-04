import { countsAsSpending, type TransactionRecord } from '@/types/transactions'
import { dayAdd } from '@/lib/planning/calendar'
import { detectSubscriptions } from '@/lib/planning/subscriptions'

export const MAX_RECENT = 120
export const MAX_MATCHED = 60

/** Merchant names come from the bank and are untrusted: keep plain characters only, short. */
export function cleanName(raw: string) {
  return raw.replace(/[^\p{L}\p{N} &'.,\-/]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Unknown'
}

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2)
const out = (t: TransactionRecord) => (countsAsSpending(t) ? t.amount : 0)

export interface LedgerContext {
  text: string
  figures: number[]
}

/**
 * Transaction-level context for the chat model: monthly and category totals, top merchants,
 * detected subscriptions, recent transactions, and transactions matching words in the question.
 * Amounts are USD; money out is positive, money in is negative, as in the bank data.
 */
export function ledgerContext(all: TransactionRecord[], question: string, today: string): LedgerContext {
  const rows = all.filter((t) => t.currency === 'USD' && !t.pending && t.date <= today).sort((a, b) => b.date.localeCompare(a.date))
  const figures: number[] = []
  const lines: string[] = []

  const months = [...new Set(rows.map((t) => t.date.slice(0, 7)))].slice(0, 3)
  lines.push('=== MONTHLY TOTALS (USD) ===')
  for (const month of months) {
    const inMonth = rows.filter((t) => t.date.startsWith(month))
    const spent = inMonth.reduce((s, t) => s + out(t), 0)
    const income = inMonth.filter((t) => t.kind === 'income').reduce((s, t) => s - t.amount, 0)
    figures.push(spent, income)
    const byCategory = new Map<string, number>()
    for (const t of inMonth) if (countsAsSpending(t)) byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + t.amount)
    const cats = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    cats.forEach(([, v]) => figures.push(v))
    lines.push(`${month}: spending ${money(spent)}, income ${money(income)}; by category: ${cats.map(([c, v]) => `${c} ${money(v)}`).join(', ')}`)
  }

  const since = dayAdd(today, -89)
  const merchants = new Map<string, { total: number; count: number }>()
  for (const t of rows) {
    if (t.date < since || !countsAsSpending(t)) continue
    const name = cleanName(t.vendor)
    const m = merchants.get(name) ?? { total: 0, count: 0 }
    merchants.set(name, { total: m.total + t.amount, count: m.count + 1 })
  }
  const top = [...merchants.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 15)
  lines.push('', '=== TOP MERCHANTS, LAST 90 DAYS (USD) ===')
  for (const [name, m] of top) {
    figures.push(m.total)
    lines.push(`${name}: ${money(m.total)} over ${m.count} charges`)
  }

  const subs = detectSubscriptions(rows, today)
  lines.push('', '=== SUBSCRIPTIONS DETECTED FROM REPEATING CHARGES ===')
  if (!subs.length) lines.push('None detected.')
  for (const s of subs) {
    figures.push(s.amount, s.monthly)
    lines.push(`${cleanName(s.name)}: ${money(s.amount)} ${s.frequency}, about ${money(s.monthly)} a month, last ${s.lastCharged}, next about ${s.date}`)
  }
  if (subs.length) figures.push(subs.reduce((s, d) => s + d.monthly, 0))

  const words = question.toLowerCase().match(/[a-z][a-z'&.-]{2,}/g) ?? []
  const stop = new Set(['the', 'and', 'for', 'how', 'much', 'did', 'spend', 'spent', 'what', 'was', 'were', 'my', 'last', 'month', 'this', 'on', 'many', 'times', 'have', 'with', 'why', 'when', 'are', 'any', 'all', 'from', 'than', 'more', 'less'])
  const terms = words.filter((w) => !stop.has(w))
  const matched = terms.length
    ? rows.filter((t) => terms.some((w) => t.vendor.toLowerCase().includes(w) || t.category.toLowerCase().replaceAll('_', ' ').includes(w))).slice(0, MAX_MATCHED)
    : []
  const recent = rows.filter((t) => t.date >= dayAdd(today, -44)).slice(0, MAX_RECENT)
  const listed = new Map([...matched, ...recent].map((t) => [t.id, t]))
  lines.push('', `=== TRANSACTIONS (date | merchant | category | amount; out positive, in negative) ===`)
  if (matched.length) lines.push(`(${matched.length} match words in the question, then recent activity)`)
  for (const t of [...listed.values()].sort((a, b) => b.date.localeCompare(a.date))) {
    figures.push(t.amount)
    lines.push(`${t.date} | ${cleanName(t.vendor)} | ${t.category} | ${money(t.amount)}`)
  }
  if (matched.length) {
    const total = matched.reduce((s, t) => s + out(t), 0)
    figures.push(total, matched.length)
    lines.push(`Matching transactions total ${money(total)} across ${matched.length} charges.`)
  }
  return { text: lines.join('\n'), figures }
}
