export type Trace = {
  agents: string[]
  tools: string[]
  verifier: string
  rejections: number
}
export function RunTrace({
  trace,
  decisions,
  status,
}: {
  trace: Trace
  decisions?: string[]
  status: string
}) {
  return (
    <details>
      <summary>Run trace</summary>
      <p>Agents: {trace.agents.join(' → ')}</p>
      <p>Completed reads: {trace.tools.join(', ') || 'none'}</p>
      <p>
        Verifier: {trace.verifier} · Rejected drafts: {trace.rejections}
      </p>
      <p>
        Decisions:{' '}
        {decisions?.join(' → ') ||
          (status === 'awaiting' ? 'Awaiting approval' : 'none')}
      </p>
    </details>
  )
}
