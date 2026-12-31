import { verifiedUser } from '@/lib/server/session'
import { syncOwner } from '@/lib/transactions/transactions'
export async function POST() {
  const user = await verifiedUser()
  if (!user) return new Response(null, {status:401})
  try {
    if (await syncOwner(user.id)) return Response.json({synced:true})
    return Response.json({error:'Reconnect the bank to sync.'},{status:409})
  } catch { return Response.json({error:'Sync unavailable. Cached history is available.'},{status:503}) }
}
