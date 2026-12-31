import 'server-only'
import { Configuration, PlaidApi, PlaidEnvironments } from 'plaid'
import { z } from 'zod'
import { service } from '@/lib/server/service'

export const plaidCredentials = z.object({
  clientId: z.string().trim().min(1).max(256),
  secret: z.string().trim().min(1).max(1024),
  environment: z.enum(['sandbox', 'production']),
})

export async function getPlaidClient() {
  const saved = await service('/vault', {action: 'read', ref: 'plaid/application'})
  const credentials = plaidCredentials.parse(saved.value ? JSON.parse(saved.value) : {
    clientId: process.env.PLAID_CLIENT_ID,
    secret: process.env.PLAID_SECRET,
    environment: process.env.PLAID_ENV || 'sandbox',
  })
  return new PlaidApi(new Configuration({
    basePath: PlaidEnvironments[credentials.environment],
    baseOptions: {
      headers: {
        'PLAID-CLIENT-ID': credentials.clientId,
        'PLAID-SECRET': credentials.secret,
      },
    },
  }))
}
