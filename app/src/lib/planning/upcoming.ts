import { dayAdd, occurs } from './calendar'
import type { Plan } from './types'

export interface Upcoming {
  date: string
  id: string
  name: string
  kind: 'bill' | 'subscription' | 'income' | 'debt'
  amount: number
}

/** Confirmed bills, paydays and debt payments from tomorrow through `days` ahead, in date order. */
export function upcoming(plan: Plan, today: string, days: number): Upcoming[] {
  const rows: Upcoming[] = []
  for (let offset = 1; offset <= days; offset++) {
    const date = dayAdd(today, offset)
    for (const s of plan.schedules) {
      if (!s.active || date < s.date || !occurs(s.date, s.frequency, date)) continue
      rows.push({ date, id: s.id, name: s.name, kind: s.kind, amount: s.kind === 'income' ? s.amount : -s.amount })
    }
    for (const d of plan.debts) {
      if (d.due === null || d.minimum === null || date < d.due || !occurs(d.due, 'monthly', date)) continue
      rows.push({ date, id: d.id, name: d.name, kind: 'debt', amount: -(d.minimum + d.extra) })
    }
  }
  return rows
}

/** Total of confirmed outflows strictly before `until`. */
export function billsBefore(rows: Upcoming[], until: string) {
  return rows.filter((r) => r.date < until && r.amount < 0).reduce((sum, r) => sum - r.amount, 0)
}
