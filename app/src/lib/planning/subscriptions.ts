import { countsAsSpending, type TransactionRecord } from '@/types/transactions'
import { dayAdd, distance } from './calendar'
import { merchantKey } from './observations'
import type { Plan, Schedule } from './types'

export interface DetectedSubscription extends Schedule {
  /** Charges that matched the pattern, oldest first. */
  occurrences: number
  lastCharged: string
  monthly: number
  /** Share of gaps that fit the cadence and amounts within the tolerance (0–1). */
  confidence: number
  sources: string[]
}

const CADENCES: { frequency: Schedule['frequency']; days: number; tolerance: number; perMonth: number }[] = [
  { frequency: 'weekly', days: 7, tolerance: 1, perMonth: 52 / 12 },
  { frequency: 'biweekly', days: 14, tolerance: 2, perMonth: 26 / 12 },
  { frequency: 'monthly', days: 30.4, tolerance: 4, perMonth: 1 },
  { frequency: 'yearly', days: 365, tolerance: 10, perMonth: 1 / 12 },
]

// Repeat purchases in these categories are habits (coffee, fuel, flights), not subscriptions.
const HABITS = new Set(['FOOD_AND_DRINK', 'TRAVEL', 'TRANSPORTATION', 'GENERAL_MERCHANDISE', 'INCOME', 'TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS'])

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Finds charges that repeat from the same merchant at a steady cadence and a steady amount:
 * weekly, every two weeks, monthly or yearly. Needs three charges (two for yearly), at least
 * 75% of the gaps on cadence, amounts within 15% of the typical charge, and a recent charge.
 */
export function detectSubscriptions(transactions: TransactionRecord[], today: string): DetectedSubscription[] {
  const groups = new Map<string, TransactionRecord[]>()
  for (const t of transactions) {
    if (t.currency !== 'USD' || !countsAsSpending(t) || t.amount <= 0 || t.date > today || HABITS.has(t.category)) continue
    const key = t.accountId + '|' + merchantKey(t)
    groups.set(key, [...(groups.get(key) ?? []), t])
  }
  const found: DetectedSubscription[] = []
  for (const [key, rows] of groups) {
    const charges = [...rows].sort((a, b) => a.date.localeCompare(b.date))
    if (charges.length < 2) continue
    const gaps = charges.slice(1).map((t, i) => distance(charges[i].date, t.date)).filter((g) => g > 0)
    if (!gaps.length) continue
    const typicalGap = median(gaps)
    const cadence = CADENCES.find((c) => Math.abs(typicalGap - c.days) <= c.tolerance)
    if (!cadence) continue
    if (charges.length < (cadence.frequency === 'yearly' ? 2 : 3)) continue
    const typicalAmount = median(charges.map((t) => t.amount))
    const onCadence = gaps.filter((g) => Math.abs(g - cadence.days) <= cadence.tolerance).length / gaps.length
    const steady = charges.filter((t) => Math.abs(t.amount - typicalAmount) <= typicalAmount * 0.15).length / charges.length
    const last = charges.at(-1)!
    const stale = distance(last.date, today) > cadence.days * 1.5 + cadence.tolerance
    if (onCadence < 0.75 || steady < 0.75 || stale) continue
    const amount = Math.round(typicalAmount * 100) / 100
    found.push({
      id: 'detected:' + key,
      name: last.vendor,
      merchant: last.merchantId || last.vendor,
      accountId: last.accountId,
      kind: 'subscription',
      amount,
      date: dayAdd(last.date, Math.round(cadence.days)),
      frequency: cadence.frequency,
      category: last.category,
      detail: last.detailedCategory ?? '',
      active: true,
      occurrences: charges.length,
      lastCharged: last.date,
      monthly: Math.round(amount * cadence.perMonth * 100) / 100,
      confidence: Math.round(Math.min(onCadence, steady) * 100) / 100,
      sources: charges.map((t) => t.id),
    })
  }
  return found.sort((a, b) => b.monthly - a.monthly)
}

/** Detected subscriptions the plan doesn't already list as a schedule. */
export function newSubscriptions(detected: DetectedSubscription[], plan: Plan) {
  const known = new Set(plan.schedules.map((s) => (s.merchant || s.name).trim().toLowerCase()))
  return detected.filter((d) => !known.has(d.merchant.trim().toLowerCase()) && !known.has(d.name.trim().toLowerCase()))
}
