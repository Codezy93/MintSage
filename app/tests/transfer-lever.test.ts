import { expect, it } from 'vitest'
import { calculate } from '@/lib/planning/engine'
import { planSchema, scenarioSchema } from '@/lib/planning/types'

it('a hypothetical transfer from savings lifts every later balance by its amount', () => {
  const plan = planSchema.parse({
    floor: 500,
    accounts: [{ id: 'chk', name: 'Checking', kind: 'cash', currency: 'USD', current: 900, available: 900, valued: '2026-12-03', source: 'manual' }],
    schedules: [{ id: 'rent', name: 'Rent', accountId: 'chk', kind: 'bill', amount: 600, date: '2026-12-05', frequency: 'monthly', category: 'RENT_AND_UTILITIES', active: true }],
  })
  const ctx = { today: '2026-12-03', accounts: [], transactions: [], historyReady: false, issues: [], suggestions: [], debts: [], observedAt: null }
  const base = calculate(plan, ctx)
  const moved = calculate(plan, ctx, scenarioSchema.parse({ transfer: 250, transferDate: '2026-12-04' }))
  expect(base.crossing).toBe('2026-12-05')
  expect(moved.lowest! - base.lowest!).toBe(250)
  expect(moved.crossing).toBe('2027-01-05') // pushed out to the next rent payment
  expect(moved.calendar[0].items).toContain('Hypothetical transfer in')
  expect(() => calculate(plan, ctx, scenarioSchema.parse({ transfer: 10, transferDate: '2027-06-01' }))).toThrow(/inside the 60-day/)
})
