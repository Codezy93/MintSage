import 'server-only'
import { authClient } from '@/lib/server/supabase'
import { cookies } from 'next/headers'
import { createHash, timingSafeEqual } from 'node:crypto'

export function matches(value: unknown, expected: string | undefined) {
  if (!expected || typeof value !== 'string') return false
  const digest = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(digest(value), digest(expected))
}
export async function verifiedUser() {
  const id = process.env.MINTSAGE_OWNER
  const token = (await cookies()).get('mintsage-session')?.value
  if (!id || !token) return null
  const { data, error } = await authClient().getUser(token)
  return !error && data.user?.id === id ? { id } : null
}
