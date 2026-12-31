import { afterEach, expect, it, vi } from 'vitest'
import { getPlaidClient } from '@/lib/plaid/config'
import { PlaidEnvironments } from 'plaid'

const vault = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/server/service', () => ({service: vault}))
afterEach(() => vi.unstubAllEnvs())

it('uses saved Plaid credentials for subsequent requests and falls back after forgetting them', async () => {
  vi.stubEnv('PLAID_CLIENT_ID', 'fallback-id')
  vi.stubEnv('PLAID_SECRET', 'fallback-secret')
  vi.stubEnv('PLAID_ENV', 'sandbox')
  vault.mockResolvedValueOnce({value: JSON.stringify({
    clientId: 'saved-id', secret: 'saved-secret', environment: 'production',
  })}).mockResolvedValueOnce({value: null})

  const saved = (await getPlaidClient())['configuration']
  expect(saved?.basePath).toBe(PlaidEnvironments.production)
  expect(saved?.baseOptions.headers).toMatchObject({
    'PLAID-CLIENT-ID': 'saved-id', 'PLAID-SECRET': 'saved-secret',
  })
  const fallback = (await getPlaidClient())['configuration']
  expect(fallback?.basePath).toBe(PlaidEnvironments.sandbox)
  expect(fallback?.baseOptions.headers['PLAID-CLIENT-ID']).toBe('fallback-id')
  expect(vault).toHaveBeenCalledWith('/vault', {action: 'read', ref: 'plaid/application'})
})
