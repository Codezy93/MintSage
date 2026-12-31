import { z } from 'zod'
import { verifiedUser } from '@/lib/server/session'
import { generate, generateJson } from '@/lib/server/service'
import { planningData } from '@/lib/planning/store'
import { runAgent, type AgentEvent } from '@/lib/ai/agent'
import { screenQuestion, REFUSALS } from '@/lib/ai/guardrails'

const body = z.object({ question: z.string().trim().min(1).max(500) })

/**
 * The Ask agent, streamed as newline-delimited JSON so each tool step shows up the moment it
 * finishes. The question is screened before any model call; the answer is checked after.
 */
export async function POST(req: Request) {
  const user = await verifiedUser()
  if (!user) return Response.json({ error: 'Authentication required' }, { status: 401 })
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Ask a question of up to 500 characters' }, { status: 400 })
  const screened = screenQuestion(parsed.data.question)
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: AgentEvent | { type: 'error'; error: string }) => controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'))
      try {
        if (!screened.ok) {
          send({ type: 'answer', answer: REFUSALS[screened.reason!], note: 'Not sent to the AI.', actions: [], checked: true })
          return
        }
        const { plan, ctx } = await planningData(user.id)
        const model = { pick: generateJson, write: (p: string) => generate(p) }
        for await (const event of runAgent(screened.question, { plan, ctx, today: ctx.today }, model)) send(event)
      } catch {
        send({ type: 'error', error: 'The AI service isn’t answering. Check it in Settings.' })
      } finally {
        controller.close()
      }
    },
  })
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } })
}
