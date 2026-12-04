import { z } from 'zod'
import { verifiedUser } from '@/lib/local/session'
import { database } from '@/lib/local/database'
import { plaidCredentials } from '@/lib/plaid/config'
import { generate, service } from '@/lib/local/service'
const provider = z.enum(['gemini','openai','claude','ollama'])
const cloud = z.enum(['gemini','openai','claude'])
const modelName = z.string().regex(/^[\w.:/-]{0,150}$/)
const command = z.discriminatedUnion('action', [
  z.object({action: z.literal('configure'), provider, model: modelName, periodic: z.boolean()}),
  z.object({action: z.literal('ai-settings'), provider, model: modelName}),
  z.object({action: z.literal('bank-updates'), enabled: z.boolean()}),
  z.object({action: z.literal('key'), provider: cloud, value: z.string().min(1).max(8192), remember: z.boolean()}),
  z.object({action: z.literal('forget'), provider: cloud}),
  plaidCredentials.extend({action: z.literal('plaid-key'), remember: z.boolean()}),
  z.object({action: z.literal('forget-plaid-key')}),
  z.object({action: z.literal('disconnect')}), z.object({action: z.literal('test')}),
])
export async function GET() {
  const user = await verifiedUser()
  if (!user) return new Response(null, {status:401})
  const sql = database()
  const [preferences] = await sql`select provider,model,periodic_sync,last_sync,ai_verified_at from local_preferences where owner_id=${user.id}`
  const [bank] = await sql`select token <> '' as linked from plaid_tokens where id=${user.id}`
  return Response.json({provider:'ollama',model:'',periodic_sync:false,...preferences,linked:!!bank?.linked})
}
export async function POST(request: Request) {
  const user = await verifiedUser()
  if (!user) return new Response(null, {status:401})
  const parsed = command.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({error:'Check settings'}, {status:400})
  const c = parsed.data, sql = database()
  try {
    if (c.action === 'configure') {
      await sql`insert into local_preferences(owner_id,provider,model,periodic_sync) values(${user.id},${c.provider},${c.model},${c.periodic})
        on conflict(owner_id) do update set provider=excluded.provider,model=excluded.model,periodic_sync=excluded.periodic_sync`
    } else if (c.action === 'ai-settings') {
      // Changing the model means it must pass a test again before Setup counts it.
      await sql`insert into local_preferences(owner_id,provider,model,ai_verified_at) values(${user.id},${c.provider},${c.model},null)
        on conflict(owner_id) do update set provider=excluded.provider,model=excluded.model,
        ai_verified_at=case when local_preferences.provider=excluded.provider and local_preferences.model=excluded.model
          then local_preferences.ai_verified_at else null end`
    } else if (c.action === 'bank-updates') {
      await sql`insert into local_preferences(owner_id,periodic_sync) values(${user.id},${c.enabled})
        on conflict(owner_id) do update set periodic_sync=excluded.periodic_sync`
    } else if (c.action === 'key' || c.action === 'forget') {
      await service('/vault', c.action === 'key' ? {action:'save',ref:'model/'+c.provider,value:c.value,remember:c.remember}
        : {action:'forget',ref:'model/'+c.provider})
      await sql`update local_preferences set ai_verified_at=null where owner_id=${user.id} and provider=${c.provider}`
    } else if (c.action === 'plaid-key') {
      const {clientId, secret, environment, remember} = c
      await service('/vault', {
        action: 'save', ref: 'plaid/application', remember,
        value: JSON.stringify({clientId, secret, environment}),
      })
    } else if (c.action === 'forget-plaid-key') {
      await service('/vault', {action: 'forget', ref: 'plaid/application'})
    } else if (c.action === 'test') {
      try {
        await generate('Reply with OK. This is a connection test.')
      } catch (error) {
        await sql`update local_preferences set ai_verified_at=null where owner_id=${user.id}`
        throw error
      }
      await sql`update local_preferences set ai_verified_at=now() where owner_id=${user.id}`
    } else {
      await sql.begin(async tx => {
        await tx`select id from auth.users where id=${user.id} for update`
        const [row] = await tx`select token from plaid_tokens where id=${user.id} for update`
        if (row?.token) await service('/vault',{action:'forget',ref:row.token})
        await tx`update plaid_tokens set token='',sync_cursor=null,history_ready=false where id=${user.id}`
        await tx`update local_preferences set periodic_sync=false where owner_id=${user.id}`
      })
    }
    return Response.json({ok:true})
  } catch { return Response.json({error:'Operation unavailable. Check the model, credential or OS credential store.'},{status:503}) }
}
