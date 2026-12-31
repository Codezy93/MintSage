import { verifiedUser } from '@/lib/server/session'
import { inboxRequest } from '@/lib/inbox/server'

async function forward(request: Request) {
  const user = await verifiedUser()
  if (!user) return Response.json({ error: 'Sign in required' }, { status: 401 })
  const offset = new URL(request.url).searchParams.get('offset') ?? '0'
  const payload = request.method === 'POST' ? await request.json().catch(() => null) : undefined
  const reply = await inboxRequest(user.id, request.method === 'POST' ? 'POST' : 'GET', offset, payload)
  return Response.json(reply.body, {
    status: reply.status,
    headers: reply.status === 200 ? { 'Cache-Control': 'private, no-store' } : undefined,
  })
}
export const GET = forward
export const POST = forward
