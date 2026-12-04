import { expect, it } from 'vitest'
import { summarize } from '@/lib/dashboard/summary'
import { upcoming, billsBefore } from '@/lib/planning/upcoming'
import { categoryName, signedCents, usd } from '@/lib/ui/format'
import { planSchema } from '@/lib/planning/types'
import type { TransactionRecord } from '@/types/transactions'

const tx = (id: string, date: string, amount: number, extra: Partial<TransactionRecord> = {}): TransactionRecord => ({
  id, date, amount, accountId: 'chk', currency: 'USD', pending: false, pendingId: null, vendor: id,
  merchantId: null, category: 'FOOD_AND_DRINK', detailedCategory: null, kind: amount < 0 ? 'refund' : 'purchase',
  needsReview: false, ...extra,
})

it('describes last month during the first week and compares it with the whole month before', () => {
  const rows = [
    tx('nov-food', '2026-11-10', 100),
    tx('nov-shop', '2026-11-12', 40, { category: 'GENERAL_MERCHANDISE' }),
    tx('oct-food', '2026-10-20', 70),
    tx('pay', '2026-11-14', -2425, { kind: 'income', category: 'INCOME' }),
    tx('pending', '2026-11-15', 500, { pending: true }),
    tx('euro', '2026-11-16', 12, { currency: 'EUR' }),
  ]
  const plan = planSchema.parse({ budgets: [{ id: 'b', category: 'FOOD_AND_DRINK', detail: '', limit: 80 }] })
  const s = summarize(rows, plan, '2026-12-02')
  expect(s.month).toBe('2026-11')
  expect(s.complete).toBe(true)
  expect(s.spent).toBe(140)
  expect(s.spentBefore).toBe(70)
  expect(s.income).toBe(2425)
  expect(s.paydays).toEqual(['2026-11-14'])
  expect(s.categories[0]).toMatchObject({ category: 'FOOD_AND_DRINK', amount: 100, limit: 80, previous: 70 })
  expect(s.daily).toHaveLength(90)
  expect(s.daily.at(-1)!.date).toBe('2026-12-02')
  expect(s.foreignExcluded).toBe(1)
})

it('compares a month in progress with the same days of the month before', () => {
  const s = summarize([tx('a', '2026-12-10', 30), tx('b', '2026-11-05', 20), tx('c', '2026-11-25', 99)], null, '2026-12-15')
  expect(s.month).toBe('2026-12')
  expect(s.spentBefore).toBe(20)
  expect(s.budgetTotal).toBeNull()
})

it('lists confirmed bills and paydays in date order and totals bills before payday', () => {
  const plan = planSchema.parse({
    schedules: [
      { id: 'rent', name: 'Rent', accountId: 'chk', kind: 'bill', amount: 1450, date: '2026-12-03', frequency: 'monthly', category: 'RENT_AND_UTILITIES', active: true },
      { id: 'pay', name: 'Paycheck', accountId: 'chk', kind: 'income', amount: 2425, date: '2026-12-15', frequency: 'biweekly', category: 'INCOME', active: true },
      { id: 'old', name: 'Paused', accountId: 'chk', kind: 'bill', amount: 9, date: '2026-12-04', frequency: 'monthly', category: 'ENTERTAINMENT', active: false },
    ],
  })
  const rows = upcoming(plan, '2026-12-02', 30)
  expect(rows.map((r) => [r.date, r.name, r.amount])).toEqual([
    ['2026-12-03', 'Rent', -1450],
    ['2026-12-15', 'Paycheck', 2425],
    ['2026-12-29', 'Paycheck', 2425],
  ])
  expect(billsBefore(rows, '2026-12-15')).toBe(1450)
})

it('formats money with real minus signs and readable categories', () => {
  expect(usd(-1643.4)).toBe('−$1,643')
  expect(usd(null)).toBe('—')
  expect(signedCents(-12.4)).toBe('−$12.40')
  expect(signedCents(2425)).toBe('+$2,425.00')
  expect(categoryName('GENERAL_MERCHANDISE')).toBe('Shopping')
  expect(categoryName('FOOD_AND_DRINK_GROCERIES')).toBe('Groceries')
  expect(categoryName('SOMETHING_NEW')).toBe('Something new')
})
