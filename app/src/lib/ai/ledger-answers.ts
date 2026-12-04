import { countsAsSpending, type TransactionRecord } from '@/types/transactions'
import { dayAdd } from '@/lib/planning/calendar'
import { categoryName, shortDate, usdCents } from '@/lib/ui/format'

/**
 * Direct spend questions ("How much did I spend at Netflix in the last 90 days?") are answered
 * from the ledger exactly, without a model, so the figure is right whatever model is selected.
 */
const ASK = /\bhow much\b.*?\b(spend|spent|pay|paid|cost|go to|went to)\b(?:.*?\b(?:at|on|to|for)\b)?\s+(.+?)(?:\s+(?:in|over|during|for)\s+(?:the\s+)?(last|past)\s+(\d+)\s+days?|\s+(this|last)\s+month|\s+in\s+total)?\s*\??$/i

export function periodFor(match: RegExpMatchArray, today: string) {
  if (match[4]) return { from: dayAdd(today, 1 - Number(match[4])), to: today, label: `in the last ${match[4]} days` }
  if (match[5]?.toLowerCase() === 'this') return { from: today.slice(0, 8) + '01', to: today, label: 'this month' }
  if (match[5]?.toLowerCase() === 'last') {
    const first = new Date(today.slice(0, 8) + '01T00:00:00Z')
    first.setUTCMonth(first.getUTCMonth() - 1)
    const start = first.toISOString().slice(0, 10)
    return { from: start, to: dayAdd(today.slice(0, 8) + '01', -1), label: 'last month' }
  }
  return { from: '0000-01-01', to: today, label: 'in your saved history' }
}

export function ledgerAnswer(question: string, transactions: TransactionRecord[], today: string): string | null {
  const match = question.trim().match(ASK)
  if (!match) return null
  const target = match[2].replace(/^(the|my)\s+/i, '').replace(/[?.!]+$/, '').trim().toLowerCase()
  if (target.length < 2) return null
  const period = periodFor(match, today)
  const rows = transactions.filter((t) => t.currency === 'USD' && countsAsSpending(t) && t.date >= period.from && t.date <= period.to)
  const byMerchant = rows.filter((t) => t.vendor.toLowerCase().includes(target))
  const byCategory = byMerchant.length ? [] : rows.filter((t) => categoryName(t.category).toLowerCase().includes(target) || t.category.toLowerCase().replaceAll('_', ' ').includes(target))
  const hits = byMerchant.length ? byMerchant : byCategory
  if (!hits.length) return null
  const total = hits.reduce((s, t) => s + t.amount, 0)
  const dates = hits.map((t) => t.date).sort()
  const name = byMerchant.length ? hits[0].vendor : categoryName(hits[0].category)
  return (
    `You spent ${usdCents(total)} ${byMerchant.length ? 'at' : 'on'} ${name} ${period.label}, across ${hits.length} ${hits.length === 1 ? 'charge' : 'charges'}` +
    (hits.length > 1 ? ` from ${shortDate(dates[0])} to ${shortDate(dates.at(-1)!)}` : ` on ${shortDate(dates[0])}`) +
    `. Largest: ${usdCents(Math.max(...hits.map((t) => t.amount)))}.`
  )
}
