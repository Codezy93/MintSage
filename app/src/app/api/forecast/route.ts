import { NextResponse } from 'next/server'
import { verifiedUser } from '@/lib/server/session'
import { requestForecast } from '@/lib/forecast/server'

export async function POST(req: Request) {
  const user = await verifiedUser()
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })
  const result = await requestForecast(user.id, await req.json().catch(() => null))
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
  return NextResponse.json({ ...result.output, input: result.input })
}
