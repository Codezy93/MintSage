import { expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { database } from '@/lib/server/database'
import { POST as periodicSync } from '@/app/api/internal/sync/route'
import { syncOwner } from '@/lib/transactions/transactions'
const fixtures = vi.hoisted(() => ({transactionsSync: vi.fn(), itemGet: vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/plaid/config',()=>({getPlaidClient: async () => (fixtures)}))
vi.mock('@/lib/server/service',()=>({bankToken: async () => 'synthetic-bank-token'}))
vi.mock('@/lib/planning/store',()=>({planningData: async()=>({}),recordBaseline:async()=>{}}))

// Only use an isolated, migrated test database with TLS.
it.skipIf(!process.env.MINTSAGE_SYNC_TEST_URL)('catches up once from a saved cursor and preserves transaction and job counts',async()=>{
  vi.stubEnv('DATABASE_URL',process.env.MINTSAGE_SYNC_TEST_URL!)
  const owner = randomUUID(), sql = database()
  vi.stubEnv('MINTSAGE_OWNER',owner)
  vi.stubEnv('CRON_SECRET','test-credential')
  try {
    await sql`insert into auth.users(id) values(${owner})`
    await sql`insert into plaid_tokens(id,token,sync_cursor) values(${owner},'bank/fixture','prior')`
    await sql`insert into local_preferences(owner_id,periodic_sync,last_sync)
      values(${owner},true,now()-interval '3 days')`
    fixtures.transactionsSync.mockImplementation(async ({cursor,access_token})=>{
      expect(access_token).toBe('synthetic-bank-token')
      return {data:{added:cursor==='prior'?[{transaction_id:'id1',account_id:'checking',date:'2025-02-01',
        iso_currency_code:'USD',amount:15,name:'shop',personal_finance_category:{primary:'FOOD'}}]:[],
        modified:[],removed:cursor==='prior'?[{transaction_id:'previous'}]:[],has_more:false,
        next_cursor:'next',transactions_update_status:'HISTORICAL_UPDATE_COMPLETE'}}
    })
    fixtures.itemGet.mockResolvedValue({data:{status:{transactions:{last_successful_update:new Date().toISOString()}}}})
    const request = () => new Request('https://mint.example/api/internal/sync',{method:'POST',headers:{Authorization:'Bearer test-credential'}})
    expect((await periodicSync(request())).status).toBe(200)
    expect((await periodicSync(request())).status).toBe(200)
    expect(fixtures.transactionsSync).toHaveBeenCalledTimes(1)
    await syncOwner(owner)
    expect(fixtures.transactionsSync.mock.calls[1][0].cursor).toBe('next')
    const [row] = await sql`select sync_cursor,transactions,history_ready from plaid_tokens where id=${owner}`
    expect(row.sync_cursor).toBe('next')
    expect(Object.keys(row.transactions)).toEqual(['id1'])
    expect(row.history_ready).toBe(true)
    const [jobs] = await sql`select count(*) as count from agent_private.runs where owner_id=${owner}`
    expect(jobs.count).toBe(3)
  } finally { vi.unstubAllEnvs(); await sql.end() }
})

it('rejects schedule invocations without the dedicated cron secret', async () => {
  vi.stubEnv('MINTSAGE_OWNER', randomUUID())
  vi.stubEnv('CRON_SECRET', 'schedule-key')
  vi.stubEnv('AGENT_SERVICE_SECRET', 'agent-key')
  try {
    const response = await periodicSync(new Request('https://mint.example/api/internal/sync', {
      method: 'POST', headers: { Authorization: 'Bearer agent-key' },
    }))
    expect(response.status).toBe(401)
  } finally { vi.unstubAllEnvs() }
})
