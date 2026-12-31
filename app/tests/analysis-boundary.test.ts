import { expect, it, vi } from 'vitest'

const generate = vi.hoisted(() => vi.fn())
vi.mock('@/lib/server/service', () => ({generate}))
vi.mock('@/lib/server/session', () => ({ verifiedUser: async () => ({ id: 'alice' }) }))

it('calls the selected model with summaries and returns its answer with calculated figures', async () => {
  vi.stubEnv('GEMINI_API_KEY', 'fixture')
  try {
    const { POST } = await import('@/app/api/analyze/route')
    generate.mockResolvedValue('Fixture analysis')
    const row = { id: 'private-id', accountId: 'private-account', vendor: 'private-vendor', merchantId: null,
      amount: 17, date: new Date().toISOString().slice(0, 10), kind: 'purchase', currency: 'USD', category: 'food',
      detailedCategory: null, pending: false, pendingId: null, needsReview: false }
    const res = await POST(new Request('http://localhost', { method: 'POST',
      body: JSON.stringify({ transactions: [row], question: 'What did I buy at private-vendor?', forecast: [] }) }))
    expect(res.status).toBe(200)
    const result = await res.json()
    expect(result.answer).toBe('Fixture analysis')
    expect(generate.mock.calls[0][0]).toMatch(/private-vendor \| food \| 17\.00/)
    expect(result.eda.totals.totalExpense).toBe(17)
    // The model may see merchant names, dates and amounts, but never transaction or account IDs.
    expect(generate.mock.calls[0][0]).not.toMatch(/private-id|private-account/)
  } finally {
    vi.unstubAllEnvs()
  }
})
