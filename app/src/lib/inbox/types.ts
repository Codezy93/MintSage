export type RunStatus =
  | 'queued' | 'approved' | 'declined' | 'open' | 'awaiting' | 'done'
  | 'automatic' | 'confirmed' | 'dismissed' | 'failed'

export interface RunTrace {
  agents: string[]
  tools: string[]
  verifier: string
  rejections: number
  rounds?: number
  candidates?: number
}

export interface Run {
  id: string
  topic: string
  status: RunStatus | string
  trigger: string
  created_at: string
  decisions?: string[]
  /** Live agent steps, written by the worker as each graph node finishes. */
  progress?: { agent: string; text: string; at: number }[]
  result: {
    trace?: RunTrace
    claims?: { label: string; text: string; evidence: string }[]
    message?: string
    fact_source?: string
    group?: string
    sources?: { id: string; sources: string[]; assumptions: string[] }[]
    proposal?: { category: string; limit: number } | null
    rescue?: { rescue: { reduction: number; pause: string; transfer: number }; summary: string } | null
  }
}

export interface MemoryItem {
  id: string
  kind: 'facts' | 'episodes'
  classification?: string
  decision?: string
  topic?: string
}

export interface InboxView {
  runs: Run[]
  memory: MemoryItem[]
  more: boolean
  policy: boolean
}

export const TOPICS: Record<string, string> = {
  cash: 'Safe to spend',
  weekly: 'Week in review',
  recurring: 'Repeating charges',
  anomaly: 'Unusual spending',
  reconciliation: 'Charges to double-check',
  scenario: 'Can I afford it?',
  budget: 'Budget suggestion',
  rescue: 'Fix a cash shortfall',
}

export const TRIGGERS: Record<string, string> = {
  user: 'You asked',
  sync: 'After bank update',
  event: 'After bank update',
  weekly: 'Every Monday',
}

/** Runs that are waiting on the person. */
export function needsDecision(run: Pick<Run, 'status'>) {
  return run.status === 'open' || run.status === 'awaiting'
}

export function isRunning(run: Pick<Run, 'status'>) {
  return run.status === 'queued' || run.status === 'approved' || run.status === 'declined'
}
