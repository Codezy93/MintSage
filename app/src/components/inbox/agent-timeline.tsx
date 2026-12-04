import { cn } from '@/lib/utils'
import type { Run } from '@/lib/inbox/types'

const TONE: Record<string, string> = {
  Supervisor: 'bg-ink text-lemon',
  Specialist: 'bg-mint text-white',
  Planner: 'bg-mint text-white',
  Writer: 'bg-[#3b5bdb] text-white',
  Critic: 'bg-[#b35c00] text-white',
  Verifier: 'bg-lemon text-ink',
  Approval: 'bg-paper text-ink border border-edge',
}

/** Each agent step as it happened; the last one pulses while the run is still going. */
export function AgentTimeline({ steps, running }: { steps: NonNullable<Run['progress']>; running: boolean }) {
  const start = steps[0]?.at ?? 0
  return (
    <ol className="m-0 flex list-none flex-col p-0" aria-live={running ? 'polite' : undefined}>
      {steps.map((s, i) => (
        <li key={i} className="agent-step relative flex items-start gap-3 pb-3 pl-6 text-sm last:pb-0">
          <span aria-hidden className={cn('absolute top-1.5 left-0 size-2.5 rounded-full bg-mint', running && i === steps.length - 1 && 'agent-orb' )} data-busy={running && i === steps.length - 1 ? true : undefined} />
          {i < steps.length - 1 && <span aria-hidden className="absolute top-4 bottom-0 left-[4px] w-0.5 bg-hairline" />}
          <span className={cn('shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold', TONE[s.agent] ?? 'bg-paper text-ink')}>{s.agent}</span>
          <span className="flex-1 text-ink">{s.text}</span>
          <span className="num lbl text-xs">+{Math.max(0, Math.round(s.at - start))}s</span>
        </li>
      ))}
      {running && (
        <li className="relative flex items-center gap-3 pl-6 text-sm text-slate">
          <span aria-hidden className="absolute left-0 grid size-2.5 place-items-center">
            <span className="agent-dots" />
          </span>
          {steps.length ? 'Working on the next step…' : 'Waiting for the agent worker…'}
        </li>
      )}
    </ol>
  )
}
