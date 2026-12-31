import { NextResponse } from 'next/server'
import { verifiedUser } from '@/lib/server/session'
import { generate } from '@/lib/server/service'
import { runEDA } from '@/lib/transactions/analysis'
import { analysisRequest } from '@/lib/transactions/contracts'
import { answerPlanning, planningIntent } from '@/lib/planning/questions'
import { answerQuestion } from '@/lib/ai/answer'
import { screenQuestion, REFUSALS } from '@/lib/ai/guardrails'
import { ledgerContext } from '@/lib/ai/ledger-context'
import { ledgerAnswer } from '@/lib/ai/ledger-answers'

export async function POST(req: Request) {
  try {
    const user = await verifiedUser()
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
    const parsed = analysisRequest.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Invalid analysis request' }, { status: 400 })
    const body = parsed.data
    const eda = runEDA(body.transactions, body.forecast)
    if (planningIntent(body.question)) {
      const screened = screenQuestion(body.question)
      if (!screened.ok)
        return NextResponse.json({ eda, answer: REFUSALS[screened.reason!], guardrail: { blocked: screened.reason, redactions: screened.redactions, retried: 0 } })
      const { planningData } = await import('@/lib/planning/store')
      const { plan, ctx } = await planningData(user.id)
      return NextResponse.json({ eda, answer: answerPlanning(body.question, plan, ctx), guardrail: { redactions: 0, retried: 0, deterministic: true } })
    }
    const today = new Date().toISOString().slice(0, 10)
    const screened = screenQuestion(body.question)
    const exact = screened.ok ? ledgerAnswer(screened.question, body.transactions, today) : null
    if (exact) return NextResponse.json({ eda, answer: exact, guardrail: { redactions: screened.redactions, retried: 0, deterministic: true } })
    const result = await answerQuestion(eda, body.question, (prompt) => generate(prompt), (question) =>
      ledgerContext(body.transactions, question, today)
    )
    return NextResponse.json({ eda, ...result })
  } catch {
    return NextResponse.json({ error: 'Selected model unavailable. Check Settings.' }, { status: 503 })
  }
}

export async function GET() {
  if (!(await verifiedUser())) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  return NextResponse.json({ status: 'ok' })
}
