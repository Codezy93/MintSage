import { matches } from '@/lib/local/session'
import { database } from '@/lib/local/database'
import { syncOwner } from '@/lib/transactions/transactions'
export async function POST(req: Request) {
  const owner = process.env.MINTSAGE_OWNER
  const secret = process.env.AGENT_SERVICE_SECRET
  if (!secret || !owner || !matches(req.headers.get('authorization'), 'Bearer ' + secret))
    return new Response(null, {status:401})
  const [due] = await database()`select 1 from local_preferences where owner_id=${owner}
    and periodic_sync and (last_sync is null or last_sync < now() - interval '1 hour')`
  if (due) await syncOwner(owner)
  return Response.json({ok:true})
}
