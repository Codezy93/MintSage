'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import type { TransactionRecord } from '@/types/transactions'
import type { Action, AgentEvent, ToolName } from '@/lib/ai/agent'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { StartRescue } from '@/components/inbox/start-rescue'
import { provider } from '@/lib/ai/providers'
import { cn } from '@/lib/utils'

const SUGGESTIONS = ['Can I afford $300 this week?', 'What are my subscriptions?', 'Where does most of my money go?']

const GLYPH: Record<ToolName, string> = {
  spending: '$',
  top_categories: '◔',
  subscriptions: '↻',
  cash_outlook: '≈',
  afford: '?',
  compare_months: '⇄',
}

type Shown = { tool: ToolName; label: string; summary: string; by: 'model' | 'rules' }
type Turn = { question: string; steps: Shown[]; answer: string | null; note?: string; actions: Action[]; error?: string }

/**
 * The Ask agent on Home. Each tool call streams in as a step while the agent works, then the
 * checked answer and any action it suggests. The agent reads; only the person changes things.
 */
export function AskCard({
  providerId,
  model,
  transactions,
  className,
}: {
  providerId: string
  model: string
  transactions: TransactionRecord[]
  forecast?: number[]
  className?: string
}) {
  const info = provider(providerId)
  const [turns, setTurns] = useState<Turn[]>([])
  const [question, setQuestion] = useState('')
  const busy = turns.at(-1)?.answer === null && !turns.at(-1)?.error
  const canAsk = !!model && transactions.length > 0

  const update = (fn: (t: Turn) => Turn) => setTurns((all) => all.map((t, i) => (i === all.length - 1 ? fn(t) : t)))

  async function ask(text: string) {
    setTurns((t) => [...t.slice(-2), { question: text, steps: [], answer: null, actions: [] }])
    try {
      const res = await fetch('/api/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: text }) })
      if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Couldn’t get an answer.')
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line) as AgentEvent | { type: 'error'; error: string }
          if (e.type === 'step') update((t) => ({ ...t, steps: [...t.steps, e.step] }))
          else if (e.type === 'answer') update((t) => ({ ...t, answer: e.answer, note: e.note, actions: e.actions }))
          else if (e.type === 'error') update((t) => ({ ...t, error: e.error }))
        }
      }
    } catch (err) {
      update((t) => ({ ...t, error: err instanceof Error ? err.message : 'Couldn’t get an answer.' }))
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = question.trim()
    if (!text || busy) return
    setQuestion('')
    void ask(text)
  }

  return (
    <Card aria-labelledby="ai-h" className={className ?? 'flex flex-[1_1_320px] flex-col gap-3.5'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-h" className="type-h2 m-0 flex items-center gap-2.5">
          <span aria-hidden className="agent-orb" data-busy={busy || undefined} />
          Ask MintSage
        </h2>
        <span className="lbl">{model ? `Agent · ${model}${info.needsKey ? '' : ' on this computer'}` : 'No AI model'}</span>
      </div>

      {!canAsk && (
        <div role="status" className="rounded-md bg-lemon-soft px-2.5 py-2 text-sm text-ink">
          {model ? 'Link a bank in ' : 'Pick an AI model in '}
          <Link href="/settings">Settings</Link> first.
        </div>
      )}

      <form onSubmit={submit} className="flex gap-2">
        <label htmlFor="ask" className="sr-only">
          Your question
        </label>
        <input
          id="ask"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={!canAsk}
          placeholder="Ask anything about your money"
          className="min-h-12 min-w-0 flex-1 rounded-lg border border-field bg-white px-3.5 text-base text-ink disabled:opacity-60"
        />
        <Button type="submit" variant="primary" disabled={!canAsk || busy} className="min-h-12 px-5">
          {busy ? 'Working…' : 'Ask'}
        </Button>
      </form>

      {turns.length === 0 && canAsk && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => void ask(s)} className="rounded-full border border-edge bg-white px-3 py-1.5 text-sm text-ink hover:border-mint hover:bg-mint-soft">
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-4" aria-live="polite">
        {turns.map((turn, i) => (
          <div key={i} className="flex flex-col gap-2.5">
            <div className="max-w-[85%] self-end rounded-[10px] bg-mint-soft px-3 py-2 text-sm text-ink">{turn.question}</div>
            <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
              {turn.steps.map((s, j) => (
                <li key={j} className="agent-step flex items-center gap-2.5 text-sm">
                  <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-lemon">
                    {GLYPH[s.tool]}
                  </span>
                  <span className="flex-1 text-slate">{s.label}</span>
                  <span className="num font-medium text-ink">{s.summary}</span>
                </li>
              ))}
              {turn.answer === null && !turn.error && (
                <li className="flex items-center gap-2.5 text-sm text-slate">
                  <span aria-hidden className="grid size-6 place-items-center">
                    <span className="agent-dots" />
                  </span>
                  {turn.steps.length === 0 ? 'Planning which tools to use…' : turn.steps.length < 4 ? 'Deciding what to check next…' : 'Writing the answer…'}
                </li>
              )}
            </ol>
            {turn.error && (
              <p role="alert" className="m-0 text-sm text-danger">
                {turn.error}
              </p>
            )}
            {turn.answer !== null && (
              <div className="agent-answer flex flex-col gap-2 rounded-lg border-l-4 border-mint bg-paper px-3.5 py-3">
                <p className="m-0 text-base leading-relaxed whitespace-pre-line text-ink">{turn.answer}</p>
                <span className="lbl text-xs">
                  {turn.steps.length > 0 && `${turn.steps.length} ${turn.steps.length === 1 ? 'step' : 'steps'}, planned by ${turn.steps[0].by === 'model' ? 'the AI' : 'MintSage rules'} · `}
                  {turn.note}
                </span>
                {turn.actions.length > 0 && (
                  <div className={cn('flex flex-wrap gap-2 pt-1')}>
                    {turn.actions.map((a) =>
                      a.kind === 'rescue' ? (
                        <StartRescue key={a.label} />
                      ) : (
                        <Button key={a.label} asChild size="sm">
                          <Link href={a.href}>{a.label}</Link>
                        </Button>
                      )
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  )
}
