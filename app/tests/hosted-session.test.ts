import { afterEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { proxy } from '@/proxy'
import { verifiedUser } from '@/lib/server/session'
import { POST } from '@/app/api/account/session/route'

const { set, getUser, signInWithPassword } = vi.hoisted(() => ({
  set: vi.fn(), getUser: vi.fn(), signInWithPassword: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => ({ set, get: () => ({ value: 'jwt' }) }) }))
vi.mock('@/lib/server/supabase', () => ({ authClient: () => ({ getUser, signInWithPassword }) }))

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

it('accepts writes only from the configured Vercel origin', () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('MINTSAGE_ORIGIN', 'https://mint.example')
  const submit = (origin: string) => proxy(new NextRequest('https://mint.example/api/account/session', {
    method: 'POST', headers: { host: 'mint.example', origin },
  })).status
  expect(submit('https://mint.example')).toBe(200)
  expect(submit('https://other.example')).toBe(403)
})

it('verifies the owner on every request and rejects the local token on Vercel', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('MINTSAGE_OWNER', 'owner')
  vi.stubEnv('MINTSAGE_SESSION_TOKEN', 'jwt')
  getUser.mockResolvedValueOnce({ data: { user: { id: 'other' } } })
    .mockResolvedValueOnce({ data: { user: { id: 'owner' } } })
  expect(await verifiedUser()).toBeNull()
  expect(await verifiedUser()).toEqual({ id: 'owner' })
  expect(getUser).toHaveBeenCalledWith('jwt')
})

it('sets a secure, expiring cookie only for the Supabase owner', async () => {
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('MINTSAGE_OWNER', 'owner')
  const login = (id: string) => {
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id }, session: { access_token: 'jwt', expires_in: 600 } } })
    return POST(new Request('https://mint.example/api/account/session', {
      method: 'POST', body: JSON.stringify({ email: 'a@example.org', password: 'test' }),
    }))
  }
  expect((await login('other')).status).toBe(401)
  expect(set).not.toHaveBeenCalled()
  expect((await login('owner')).ok).toBe(true)
  expect(set).toHaveBeenCalledWith('mintsage-session', 'jwt', {
    secure: true, sameSite: 'strict', httpOnly: true, path: '/', maxAge: 600,
  })
})

it('rejects a foreign host and permits server callbacks without a browser origin', () => {
  vi.stubEnv('MINTSAGE_ORIGIN', 'https://mint.example')
  const request = (host: string, path: string) => proxy(new NextRequest('https://mint.example' + path, {
    method: 'POST', headers: { host },
  })).status
  expect(request('other.example', '/api/internal/sync')).toBe(403)
  expect(request('mint.example', '/api/account/session')).toBe(403)
  expect(request('mint.example', '/api/internal/sync')).toBe(200)
})
