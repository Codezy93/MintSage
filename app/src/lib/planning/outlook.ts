import { dayAdd } from './calendar'
import type { Report } from './engine'

/**
 * Lowest balance (today included), days under the safety buffer, and the first negative day.
 * Today counts because a projection that starts below the buffer is already a problem.
 */
export function outlook(r: Report) {
  const days = r.calendar.filter((d) => d.balance !== null).map((d) => ({ date: d.date, balance: d.balance as number }))
  const today = r.opening === null ? [] : [{ date: r.calendar[0] ? dayAdd(r.calendar[0].date, -1) : '', balance: r.opening, today: true }]
  const all: { date: string; balance: number; today?: boolean }[] = [...today, ...days]
  const low = all.reduce<(typeof all)[number] | null>((a, d) => (a === null || d.balance < a.balance ? d : a), null)
  const under = days.filter((d) => d.balance < r.floor)
  const negative = all.find((d) => d.balance < 0)
  const shortToday = r.opening !== null && r.opening < r.floor
  return {
    low,
    under: under.length,
    firstUnder: shortToday ? (today[0]?.date ?? null) : (under[0]?.date ?? null),
    negative: negative?.date ?? null,
    shortToday,
    /** How far today's balance sits under the buffer (0 when it doesn't). */
    shortBy: shortToday ? r.floor - r.opening! : 0,
  }
}
