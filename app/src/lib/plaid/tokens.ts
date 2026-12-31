import 'server-only'
import { randomUUID } from 'node:crypto'
import { database } from '@/lib/server/database'
import { service } from '@/lib/server/service'

export async function savePlaidToken(user: {id: string}, token: string, itemId: string, remember = true) {
  const ref = 'bank/' + randomUUID()
  await service('/vault', {action: 'save', ref, value: token, remember})
  const sql = database()
  const old = await sql.begin(async tx => {
    await tx`select id from auth.users where id=${user.id} for update`
    const [prior] = await tx`select token,item_id from plaid_tokens where id=${user.id}`
    if (prior?.token && prior.item_id !== itemId)
      throw new Error('Disconnect the existing bank first')
    if (prior?.item_id && prior.item_id !== itemId) {
      await tx`insert into bank_history(owner_id,item_id,transactions)
        select id,item_id,transactions from plaid_tokens where id=${user.id}
        on conflict(owner_id,item_id) do update set transactions=excluded.transactions`
      await tx`update plaid_tokens set transactions='{}',sync_cursor=null,sync_revision=sync_revision+1,
        history_ready=false,history_checked=null where id=${user.id}`
    }
    await tx`insert into plaid_tokens(id,token,item_id) values(${user.id},${ref},${itemId})
      on conflict(id) do update set token=excluded.token,item_id=excluded.item_id`
    return prior?.token
  }).catch(async error => {
    await service('/vault', {action: 'forget', ref})
    throw error
  })
  if (old) await service('/vault', {action: 'forget', ref: old})
}
