'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LocalTime } from '@/components/app/local-time'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { isRunning, needsDecision, TOPICS, TRIGGERS, type InboxView as View, type Run } from '@/lib/inbox/types'
import { categoryName } from '@/lib/ui/format'
import { cn } from '@/lib/utils'
import { runTitle } from '@/lib/inbox/title'
import { useInboxAction } from './use-inbox-action'
import { AgentTimeline } from './agent-timeline'

function chip(run: Run): { label: string; tone: 'attention' | 'done' | 'neutral' | 'danger' } {
  if (needsDecision(run)) return { label: 'Needs a decision', tone: 'attention' }
  if (isRunning(run)) return { label: 'Running', tone: 'neutral' }
  if (run.status === 'failed') return { label: "Couldn't finish", tone: 'danger' }
  if (run.status === 'automatic') return { label: 'Dismissed for you', tone: 'neutral' }
  const done: Record<string, string> = { confirmed: 'Confirmed', dismissed: 'Dismissed', done: 'Done' }
  return { label: done[run.status] ?? 'Done', tone: 'done' }
}

const LABELS: Record<string, string> = { Observed: 'From your bank', Forecast: 'Forecast', Hypothetical: 'If you do this' }

/** Agent statements carry raw category codes (FOOD_AND_DRINK); show readable names. */
function readable(text: string) {
  return text.replace(/\b[A-Z][A-Z_]{3,}\b/g, (code) => categoryName(code))
}

const title = runTitle

function Detail({ run, busy, send }: { run: Run; busy: boolean; send: (p: object) => void }) {
  const status = chip(run)
  const r = run.result
  const actions: { action: string; label: string; primary?: boolean }[] =
    run.status === 'awaiting'
      ? r.rescue
        ? [
            { action: 'approve', label: 'Apply this fix', primary: true },
            { action: 'decline', label: 'Keep my plan as is' },
          ]
        : [
            { action: 'approve', label: 'Apply new budget', primary: true },
            { action: 'decline', label: 'Keep current budget' },
          ]
      : run.status === 'open'
        ? [
            { action: 'confirm', label: 'Confirm', primary: true },
            { action: 'dismiss', label: 'Dismiss' },
          ]
        : run.status === 'automatic'
          ? [{ action: 'reverse', label: 'Undo automatic dismissal' }]
          : []

  if (isRunning(run))
    return (
      <article aria-labelledby="run-h" className="flex flex-col gap-3.5 rounded-xl border border-edge bg-white p-7">
        <Badge tone="done" className="self-start">
          Running
        </Badge>
        <h2 id="run-h" className="type-h2 m-0 text-2xl">
          {run.status === 'queued' ? `Checking ${(TOPICS[run.topic] ?? 'this').toLowerCase()}…` : 'Applying your decision…'}
        </h2>
        <p className="m-0 text-sm text-slate">
          {TRIGGERS[run.trigger] === 'You asked' ? 'You started this' : `Started automatically${run.trigger === 'weekly' ? ' for the week' : ' after a bank update'}`}{' '}
          <LocalTime iso={run.created_at} />. You can leave this page.
        </p>
        <AgentTimeline steps={run.progress ?? []} running />
      </article>
    )

  return (
    <Card aria-labelledby="run-h" className="flex flex-col gap-[18px] p-7">
      <div>
        <Badge tone={status.tone}>{status.label}</Badge>
        <h2 id="run-h" className="type-h2 mt-3 mb-0 text-2xl">
          {title(run)}
        </h2>
        <p className="mt-2.5 mb-0 text-base text-slate">
          {TRIGGERS[run.trigger] ?? 'Started'} · <LocalTime iso={run.created_at} />
        </p>
      </div>

      {r.claims?.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {(r.proposal ? r.claims.slice(0, 1) : r.claims).map((c, i) => (
            <li key={i} className="border-t-2 border-ink pt-3">
              <div className="lbl">{LABELS[c.label] ?? c.label}</div>
              <p className="mt-0.5 mb-0 text-lg leading-relaxed">{readable(c.text)}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {r.message && <p className="m-0 text-lg leading-relaxed">{r.message}</p>}
      {run.status === 'failed' && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 text-base text-danger">This didn&rsquo;t finish.</p>
          <Button variant="primary" disabled={busy} onClick={() => send({ action: 'start', id: crypto.randomUUID(), topic: run.topic })}>
            Try again
          </Button>
        </div>
      )}
      {run.status === 'awaiting' && r.rescue && (
        <p className="m-0 text-base text-slate">
          Approving updates your plan. Transfers stay a reminder.
        </p>
      )}
      {run.status === 'awaiting' && r.proposal && (
        <p className="m-0 text-base text-slate">Nothing changes until you choose.</p>
      )}

      {run.progress?.length ? (
        <details className="disclosure" open={needsDecision(run) || undefined}>
          <summary>How the agents worked · {run.progress.length} steps</summary>
          <div className="pt-1 pb-2">
            <AgentTimeline steps={run.progress} running={false} />
          </div>
        </details>
      ) : null}
      {r.sources?.length ? (
        <details className="disclosure">
          <summary>How MintSage found this</summary>
          <ol className="m-0 pl-5 text-sm leading-7 text-slate">
            {r.sources.map((s) => (
              <li key={s.id}>
                {s.assumptions.join(' ') || 'Read from your saved records.'}
                {s.sources.length > 0 && ` Based on ${s.sources.length} ${s.sources.length === 1 ? 'record' : 'records'}.`}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {r.trace && (
        <details className="disclosure">
          <summary>Run details</summary>
          <dl className="m-0 grid gap-1 text-sm text-slate">
            <div>
              <dt className="inline font-medium text-ink">Steps: </dt>
              <dd className="inline">{r.trace.agents.join(' → ')}</dd>
            </div>
            {r.trace.candidates !== undefined && (
              <div>
                <dt className="inline font-medium text-ink">Plans simulated: </dt>
                <dd className="inline">
                  {r.trace.candidates} in {r.trace.rounds ?? 1} {r.trace.rounds === 1 ? 'round' : 'rounds'}
                </dd>
              </div>
            )}
            <div>
              <dt className="inline font-medium text-ink">Records read: </dt>
              <dd className="inline">{r.trace.tools.join(', ') || 'none'}</dd>
            </div>
            <div>
              <dt className="inline font-medium text-ink">Checked by: </dt>
              <dd className="inline">
                {r.trace.verifier}
                {r.trace.rejections ? ` · ${r.trace.rejections} draft${r.trace.rejections === 1 ? '' : 's'} rejected` : ''}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium text-ink">Decisions: </dt>
              <dd className="inline">{run.decisions?.join(' → ') || (run.status === 'awaiting' ? 'Waiting for you' : 'none')}</dd>
            </div>
          </dl>
        </details>
      )}

      {(actions.length > 0 || (r.fact_source && ['open', 'confirmed'].includes(run.status))) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {actions.map((a) => (
            <Button key={a.action} variant={a.primary ? 'primary' : 'outline'} disabled={busy} onClick={() => send({ action: a.action, id: run.id })}>
              {a.label}
            </Button>
          ))}
          {r.fact_source && ['open', 'confirmed'].includes(run.status) && (
            <Button variant="text" disabled={busy} onClick={() => send({ action: 'rent_split', id: run.id })}>
              Remember as rent split
            </Button>
          )}
        </div>
      )}
      {run.topic === 'weekly' && run.status === 'done' && (
        <Link href="/dashboard" className="inline-flex min-h-11 items-center text-sm font-medium">
          Open Home
        </Link>
      )}
    </Card>
  )
}

function memoryText(m: View['memory'][number]) {
  if (m.classification === 'rent_split') return 'A charge is a shared rent payment'
  if (m.classification) return categoryName(m.classification)
  const topic = TOPICS[m.topic ?? ''] ?? 'A review'
  return `${topic}: you ${m.decision ?? 'decided'}`
}

/** Inbox list and detail. Fresh data comes from the server every 10 seconds. */
export function InboxView({ view, offset, initial }: { view: View; offset: number; initial?: string }) {
  const router = useRouter()
  const { send, busy, error } = useInboxAction()
  const waiting = view.runs.filter(needsDecision)
  const finished = view.runs.filter((r) => !needsDecision(r) && !isRunning(r))
  const [selected, setSelected] = useState<string | null>(initial ?? null)
  const current = view.runs.find((r) => r.id === selected) ?? view.runs.find(isRunning) ?? waiting[0] ?? view.runs[0]
  // Waiting and running reviews plus the latest few stay visible; older ones fold away.
  const active = view.runs.filter((r) => needsDecision(r) || isRunning(r))
  const rest = view.runs.filter((r) => !needsDecision(r) && !isRunning(r))
  const recent = [...active, ...rest.slice(0, Math.max(0, 6 - active.length))]
  const older = rest.slice(Math.max(0, 6 - active.length))
  const item = (run: Run) => {
    const c = chip(run)
    return (
      <button
        key={run.id}
        type="button"
        aria-current={run.id === current?.id}
        onClick={() => setSelected(run.id)}
        className={cn(
          'flex w-full cursor-pointer flex-col gap-2 rounded-lg border border-transparent bg-transparent px-4 py-3.5 text-left text-sm text-ink hover:bg-paper',
          'aria-[current=true]:border-mint aria-[current=true]:bg-white'
        )}
      >
        <span className="flex w-full justify-between gap-2">
          <span className="text-base font-medium">{TOPICS[run.topic] ?? 'Check'}</span>
          <span className="lbl num whitespace-nowrap">
            <LocalTime iso={run.created_at} mode="time" />
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-2">
          <Badge tone={c.tone}>{c.label}</Badge>
          {isRunning(run) && run.progress?.length ? <span className="lbl truncate text-xs">{run.progress.at(-1)!.text}</span> : null}
        </span>
      </button>
    )
  }

  // Poll fast while an agent is working so its steps appear live; slowly otherwise.
  const working = view.runs.some(isRunning)
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), working ? 2000 : 10000)
    return () => clearInterval(timer)
  }, [router, working])

  return (
    <div className="flex flex-wrap items-start gap-5">
      <section aria-label="Reviews" className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
        <div className="flex items-center justify-between px-2 pb-2.5">
          <span className="text-sm font-medium">
            Needs you · <span className="num">{waiting.length}</span>
          </span>
          <span className="lbl">
            Done · <span className="num">{finished.length}</span>
          </span>
        </div>
        {view.runs.length === 0 && <p className="lbl px-2">Nothing yet. Press Check now.</p>}
        {recent.map(item)}
        {older.length > 0 && (
          <details className="disclosure px-2">
            <summary>Earlier · {older.length}</summary>
            {older.map(item)}
          </details>
        )}
        {(offset > 0 || view.more) && (
          <div className="flex gap-2 px-2 pt-2">
            {offset > 0 && (
              <Button asChild size="sm">
                <Link href={`?offset=${Math.max(0, offset - 50)}`}>Newer</Link>
              </Button>
            )}
            {view.more && (
              <Button asChild size="sm">
                <Link href={`?offset=${offset + 50}`}>Older</Link>
              </Button>
            )}
          </div>
        )}
      </section>

      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        {error && (
          <p role="alert" className="m-0 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {error}
          </p>
        )}
        {current && <Detail run={current} busy={busy} send={send} />}

        <details className="disclosure rounded-xl border border-edge bg-white px-5 py-3">
          <summary className="text-sm font-medium">What MintSage remembers · {view.memory.length}</summary>
          <div className="mt-2 flex flex-col gap-2.5">
          {view.memory.length === 0 && <p className="lbl m-0">Nothing yet.</p>}
          {view.memory.map((m, i) => (
            <div key={m.kind + m.id} className={cn('flex flex-wrap items-center gap-3 py-2.5 text-base', i < view.memory.length - 1 && 'border-b border-hairline')}>
              <span className="flex-[1_1_260px]">{memoryText(m)}</span>
              <span className="lbl">{m.kind === 'facts' ? 'Fact' : 'Decision'}</span>
              <Button disabled={busy} onClick={() => send({ action: 'forget', kind: m.kind, id: m.id })}>
                Forget
              </Button>
            </div>
          ))}
          <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-2 border-t border-hairline pt-2 text-sm text-slate">
            <input
              type="checkbox"
              checked={view.policy}
              disabled={busy}
              onChange={(e) => send({ action: 'policy', enabled: e.target.checked })}
              className="size-[18px] accent-mint"
            />
            Auto-hide a duplicate charge after I dismiss it 3 times
          </label>
          </div>
        </details>
      </div>
    </div>
  )
}
