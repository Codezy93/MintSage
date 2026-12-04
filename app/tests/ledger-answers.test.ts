import { expect, it } from 'vitest'
import { ledgerAnswer } from '@/lib/ai/ledger-answers'
import { checkAnswer } from '@/lib/ai/guardrails'
import type { TransactionRecord } from '@/types/transactions'

let n = 0
const tx = (date: string, vendor: string, amount: number, category = 'GENERAL_SERVICES', pending = false): TransactionRecord => ({
  id: 'x' + n++, accountId: 'chk', date, amount, currency: 'USD', pending, pendingId: null, vendor, merchantId: null,
  category, detailedCategory: null, kind: amount < 0 ? 'income' : 'purchase', needsReview: false,
})
const today = '2026-12-03'
const rows = [
  tx('2026-11-20', 'Tectra Inc', 500), tx('2026-10-20', 'Tectra Inc', 1000), tx('2026-06-01', 'Tectra Inc', 700),
  tx('2026-11-28', 'KFC', 12.5, 'FOOD_AND_DRINK'), tx('2026-11-29', 'KFC', 9, 'FOOD_AND_DRINK', true),
  tx('2026-11-15', 'Payroll', -2000, 'INCOME'),
]

it('answers direct spend questions exactly from the ledger', () => {
  expect(ledgerAnswer('How much did I spend at Tectra Inc in the last 90 days?', rows, today)).toBe(
    'You spent $1,500.00 at Tectra Inc in the last 90 days, across 2 charges from Oct 20 to Nov 20. Largest: $1,000.00.'
  )
  expect(ledgerAnswer('How much did I spend at Tectra Inc?', rows, today)).toMatch(/^You spent \$2,200\.00 at Tectra Inc in your saved history, across 3 charges/)
  expect(ledgerAnswer('How much did I spend on food and drink last month?', rows, today)).toMatch(/^You spent \$12\.50 on Food and drink last month, across 1 charge on Nov 28/)
  expect(ledgerAnswer('Why is spending up?', rows, today)).toBeNull()
  expect(ledgerAnswer('How much did I spend at Nowhere Cafe?', rows, today)).toBeNull()
})

it('rejects a "how much" answer that gives no figure', () => {
  expect(checkAnswer('Okay, I understand. I will follow the rules.', [100], 'How much did I spend?').violations).toContain('does not answer with a figure')
  expect(checkAnswer('You spent $100.', [100], 'How much did I spend?').ok).toBe(true)
})

it('rejects an acknowledgement in place of an answer', () => {
  expect(checkAnswer('Okay, I understand. I will answer your question based on the provided data.', [1], 'What should I cut?').violations).toContain('is not an answer')
  expect(checkAnswer('Dining went up the most; cut takeout first.', [1], 'What should I cut?').ok).toBe(true)
})
