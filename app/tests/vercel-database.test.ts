import { afterEach, expect, it, vi } from 'vitest'

const connect = vi.hoisted(() => vi.fn(() => ({})))
vi.mock('server-only', () => ({}))
vi.mock('postgres', () => ({ default: connect }))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  connect.mockClear()
})

it('uses the Vercel pooler with verified TLS and no prepared statements', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const url = 'postgresql://postgres.fixture:p%3Fss@pooler.example:6543/postgres'
  vi.stubEnv('POSTGRES_URL', url + '?sslmode=require&pgbouncer=true')
  const { database } = await import('@/lib/server/database')
  database()
  expect(connect).toHaveBeenCalledWith(url, expect.objectContaining({ ssl: 'verify-full', prepare: false }))
})

it('preserves an explicit database override', async () => {
  vi.stubEnv('DATABASE_URL', 'postgresql://override.example/postgres')
  vi.stubEnv('POSTGRES_URL', 'postgresql://integration.example/postgres')
  const { database } = await import('@/lib/server/database')
  database()
  expect(connect).toHaveBeenCalledWith('postgresql://override.example/postgres', expect.any(Object))
})

it('uses the public Supabase root with hostname verification for the pooler', async () => {
  vi.stubEnv('DATABASE_URL', '')
  const url = 'postgresql://postgres.fixture:example@aws-0-us-east-1.pooler.supabase.com:6543/postgres'
  vi.stubEnv('POSTGRES_URL', url)
  const { database } = await import('@/lib/server/database')
  database()
  expect(connect).toHaveBeenCalledWith(url, expect.objectContaining({
    ssl: { ca: expect.stringContaining('BEGIN CERTIFICATE'), rejectUnauthorized: true },
  }))
})
