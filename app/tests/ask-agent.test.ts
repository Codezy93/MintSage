import { expect, it } from 'vitest'
import { rulePlan, runAgent, runTool, whenFromQuestion, wrongLabels, type AgentEvent } from '@/lib/ai/agent'
import { planSchema } from '@/lib/planning/types'
import type { TransactionRecord } from '@/types/transactions'

const tx = (date: string, vendor: string, amount: number, category = 'FOOD_AND_DRINK'): TransactionRecord => ({
  id: vendor + date, accountId: 'chk', date, amount, currency: 'USD', pending: false, pendingId: null, vendor, merchantId: null,
  category, detailedCategory: null, kind: 'purchase', needsReview: false,
})
const plan = planSchema.parse({
  floor: 500,
  accounts: [{ id: 'chk', name: 'Checking', kind: 'cash', currency: 'USD', current: 900, available: 900, valued: '2026-12-03', source: 'manual' }],
  schedules: [{ id: 'rent', name: 'Rent', accountId: 'chk', kind: 'bill', amount: 600, date: '2026-12-05', frequency: 'monthly', category: 'RENT_AND_UTILITIES', active: true }],
})
const transactions = [tx('2026-11-20', 'Uber', 12.5, 'TRANSPORTATION'), tx('2026-11-28', 'Uber', 7.5, 'TRANSPORTATION'), tx('2026-12-01', 'Blue Bottle', 6)]
const ctx = { today: '2026-12-03', accounts: [], transactions, historyReady: false, issues: [], suggestions: [], debts: [], observedAt: null }
const data = { plan, ctx, today: '2026-12-03' }

async function collect(gen: AsyncGenerator<AgentEvent>) {
  const out: AgentEvent[] = []
  for await (const e of gen) out.push(e)
  return out
}

it('plans with rules from the question when no model is usable', () => {
  expect(rulePlan('How much did I spend at Uber this month?', ['Uber']).map((c) => c.tool)).toEqual(['spending'])
  expect(rulePlan('Can I afford $300?', [])[0]).toMatchObject({ tool: 'afford', amount: 300 })
  expect(rulePlan('What are my subscriptions?', []).map((c) => c.tool)).toContain('subscriptions')
})

it('follows the model’s tool picks, then answers with figures from the tools', async () => {
  const picks = ['{"tool":"spending","target":"uber","days":30}', '{"tool":"answer"}']
  const events = await collect(
    runAgent('How much did I spend on Uber?', data, { pick: async () => picks.shift()!, write: async () => 'You spent $20.00 at Uber in the last 30 days.' })
  )
  const steps = events.filter((e) => e.type === 'step')
  expect(steps).toHaveLength(1)
  expect(steps[0]).toMatchObject({ step: { tool: 'spending', by: 'model', summary: '$20.00 · 2 charges' } })
  expect(events.at(-1)).toMatchObject({ type: 'answer', checked: true, answer: 'You spent $20.00 at Uber in the last 30 days.' })
})

it('falls back to rules and to the tool facts when the model invents figures', async () => {
  const events = await collect(
    runAgent('How much did I spend at Uber?', data, { pick: async () => 'not json', write: async () => 'You spent $7,777.77 at Uber.' })
  )
  expect(events.find((e) => e.type === 'step')).toMatchObject({ step: { tool: 'spending', by: 'rules' } })
  const answer = events.at(-1) as Extract<AgentEvent, { type: 'answer' }>
  expect(answer.checked).toBe(false)
  expect(answer.answer).toContain('$20.00')
  expect(answer.answer).not.toContain('7,777')
})

it('offers the fix as a button when cash will dip under the buffer, and never acts itself', async () => {
  const events = await collect(runAgent('Am I okay on cash?', data, { pick: async () => '{"tool":"cash_outlook"}', write: async () => 'Checking is $900 today.' }))
  const answer = events.at(-1) as Extract<AgentEvent, { type: 'answer' }>
  expect(answer.actions).toContainEqual({ kind: 'rescue', label: 'Help me fix this' })
})

it('rejects an answer that contradicts the simulation, and ignores invented targets', async () => {
  const picks = ['{"tool":"afford","amount":800,"target":"Uber"}', '{"tool":"answer"}']
  const events = await collect(runAgent('Can I afford $800?', data, { pick: async () => picks.shift()!, write: async () => 'Yes, you can afford $800.' }))
  const step = events.find((e) => e.type === 'step') as Extract<AgentEvent, { type: 'step' }>
  expect(step.step.target).toBeUndefined()
  expect(step.step.summary).toBe('Dips below buffer')
  const answer = events.at(-1) as Extract<AgentEvent, { type: 'answer' }>
  expect(answer.checked).toBe(false)
  expect(answer.answer.startsWith('Not without dipping below your safety buffer.')).toBe(true)
})

it('rejects a count that no tool returned', async () => {
  const { wrongCounts } = await import('@/lib/ai/agent')
  expect(wrongCounts('You have one subscription costing $500.', [2, 579])).toEqual(['says one subscription'])
  expect(wrongCounts('You have two subscriptions costing $579 a month.', [2, 579])).toEqual([])
})

it('reads the purchase date from the question', () => {
  // 2026-12-03 is a Thursday.
  expect(whenFromQuestion('Can I buy a $1,200 laptop next Friday?', '2026-12-03')).toBe('2026-12-11')
  expect(whenFromQuestion('Can I buy it on Friday?', '2026-12-03')).toBe('2026-12-04')
  expect(whenFromQuestion('a $300 trip this weekend', '2026-12-03')).toBe('2026-12-05')
  expect(whenFromQuestion('buy it in 10 days', '2026-12-03')).toBe('2026-12-13')
  expect(whenFromQuestion('pay for it on Dec 18', '2026-12-03')).toBe('2026-12-18')
  expect(whenFromQuestion('Can I afford $300?', '2026-12-03')).toBe('2026-12-04')
  expect(runTool({ tool: 'afford', amount: 100, date: '2026-12-18' }, data).label).toBe('Simulated a $100.00 purchase on Fri, Dec 18')
})

it('drops a purchase simulation when nobody is buying anything', async () => {
  const picks = ['{"tool":"subscriptions"}', '{"tool":"afford","amount":50}']
  const events = await collect(runAgent('Which subscriptions could I cancel to free up $50 a month?', data, { pick: async () => picks.shift() ?? '{"tool":"answer"}', write: async () => 'No steady repeating charges were found.' }))
  expect(events.filter((e) => e.type === 'step').map((e) => (e.type === 'step' ? e.step.tool : ''))).not.toContain('afford')
})

it('compares full months early in a month and names the category that changed most', () => {
  const step = runTool({ tool: 'compare_months' }, data)
  expect(step.label).toBe('Compared November with October')
  expect(step.facts.join(' ')).toContain('The biggest change was Transport: $20 more.')
})

it('rejects a real figure under the wrong label', () => {
  const uber = runTool({ tool: 'spending', target: 'uber', days: 30 }, data)
  expect(wrongLabels('You spent $20 on Uber this month.', [uber])).toEqual([])
  expect(wrongLabels('You spent $20.00 at Uber.', [uber])).toEqual([])
  expect(wrongLabels('You spent $26 on Uber this month.', [uber, runTool({ tool: 'spending', days: 30 }, data)])).toHaveLength(1)
  const sim = runTool({ tool: 'afford', amount: 1200 }, data)
  const low = Math.round(sim.figures[1])
  expect(wrongLabels('After the laptop, your balance will be $900.', [sim])).toHaveLength(1)
  expect(wrongLabels('After the laptop, your balance would drop to $' + low + '.', [sim])).toEqual([])
  expect(wrongLabels('A $1,200 laptop would leave you with a balance of $900.', [sim])).toHaveLength(1)
  expect(wrongLabels('That is $900 minus $1,200 = -$300, below your buffer.', [sim])).toHaveLength(1)
})

it('rejects a refusal or a reply that never answers the purchase question', async () => {
  const { evades } = await import('@/lib/ai/agent')
  expect(evades('I cannot provide financial advice. Is there anything else I can help you with?', 'no')).toBeTruthy()
  expect(evades('Your checking balance is $900 today.', 'no')).toMatch(/does not say/)
  expect(evades('No, it would dip below your safety buffer.', 'no')).toBeNull()
  expect(evades('Not without dipping below your buffer: the low point is $28.', 'no')).toBeNull()
  expect(evades('You spent $20 at Uber.', undefined)).toBeNull()
  const events = await collect(runAgent('Can I afford $800?', data, { pick: async () => '{"tool":"afford","amount":800}', write: async () => 'I cannot provide financial advice. Is there anything else I can help you with?' }))
  const answer = events.at(-1) as Extract<AgentEvent, { type: 'answer' }>
  expect(answer.checked).toBe(false)
  expect(answer.answer.startsWith('Not without dipping below your safety buffer.')).toBe(true)
})
