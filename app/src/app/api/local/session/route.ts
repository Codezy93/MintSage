import { cookies } from 'next/headers'
import { matches } from '@/lib/local/session'

export async function POST(request: Request) {
  const data = await request.json().catch(() => null)
  const token = process.env.MINTSAGE_SESSION_TOKEN
  if (!token || !matches(data?.code, process.env.MINTSAGE_UNLOCK_TOKEN))
    return Response.json({error: 'Invalid unlock code'}, {status: 401})
  const jar = await cookies()
  jar.set('mintsage-session', token, {httpOnly: true, sameSite: 'strict', path: '/'})
  return Response.json({unlocked: true})
}
export async function DELETE() {
  const jar = await cookies()
  jar.delete('mintsage-session')
  return Response.json({locked: true})
}
