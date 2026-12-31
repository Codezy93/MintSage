import { authClient } from '@/lib/server/supabase'
import { cookies } from 'next/headers'

export async function POST(request: Request) {
  const data = await request.json().catch(() => null)
  const { email, password } = data ?? {}
  if (!process.env.MINTSAGE_OWNER || typeof email !== 'string' || typeof password !== 'string')
    return Response.json({ error: 'Invalid credentials' }, { status: 401 })
  const { data: result, error } = await authClient().signInWithPassword({ email, password })
  if (error || !result.session || result.user?.id !== process.env.MINTSAGE_OWNER)
    return Response.json({ error: 'Invalid credentials' }, { status: 401 })
  const jar = await cookies()
  jar.set('mintsage-session', result.session.access_token, {
    httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: result.session.expires_in,
  })
  return Response.json({ unlocked: true })
}
export async function DELETE() {
  const jar = await cookies()
  const token = jar.get('mintsage-session')?.value
  if (token) await authClient().admin.signOut(token, 'local').catch(() => null)
  jar.delete('mintsage-session')
  return Response.json({locked: true})
}
