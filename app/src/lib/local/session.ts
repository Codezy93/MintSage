import 'server-only'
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
  return id && matches(token, process.env.MINTSAGE_SESSION_TOKEN) ? {id} : null
}
