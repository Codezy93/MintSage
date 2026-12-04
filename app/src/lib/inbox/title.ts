import { categoryName, usdCents } from '@/lib/ui/format'
import { TOPICS, type Run } from './types'

/** One-line name for a run, used in the Alerts list and on Home. */
export function runTitle(run: Pick<Run, 'topic' | 'result'>) {
  if (run.result.rescue) return `Fix: ${run.result.rescue.summary}`
  if (run.result.proposal) return `Set your ${categoryName(run.result.proposal.category).toLowerCase()} budget to ${usdCents(run.result.proposal.limit)}?`
  return TOPICS[run.topic] ?? 'Check'
}
