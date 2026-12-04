import 'server-only'
import { agentOrigin } from '@/lib/local/service'
import type { InboxView } from './types'

export interface AgentReply {
  status: number
  body: unknown
}

/** Forwards an inbox call to the local agent API as the verified owner. */
export async function inboxRequest(owner: string, method: 'GET' | 'POST', offset: string, payload?: unknown): Promise<AgentReply> {
  const base = process.env.AGENT_SERVICE_URL,
    secret = process.env.AGENT_SERVICE_SECRET
  if (!base || !secret) return { status: 503, body: { error: 'The agent service is not configured.' } }
  try {
    const url = new URL('/inbox', base)
    if (url.origin !== agentOrigin()) throw Error()
    url.searchParams.set('offset', offset)
    const upstream = await fetch(url, {
      method,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + secret, 'X-MintSage-User': owner, 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(payload) : undefined,
    })
    if (!upstream.ok)
      return {
        status: upstream.status,
        body: {
          error: upstream.status === 409 ? 'This finding has changed. Refresh the inbox.' : 'Unable to complete the inbox request.',
        },
      }
    return { status: 200, body: await upstream.json() }
  } catch {
    return { status: 503, body: { error: 'Agent service unavailable.' } }
  }
}

/** First inbox page for server rendering. Returns an error message instead of throwing. */
export async function loadInbox(owner: string): Promise<{ view: InboxView | null; error: string | null }> {
  const reply = await inboxRequest(owner, 'GET', '0')
  if (reply.status !== 200) return { view: null, error: (reply.body as { error?: string }).error ?? 'Agent service unavailable.' }
  return { view: reply.body as InboxView, error: null }
}
