import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { verifiedUser } from '@/lib/server/session'
import { requireSetup } from '@/lib/server/setup'
import { planningData } from '@/lib/planning/store'
import { inboxRequest } from '@/lib/inbox/server'
import { needsDecision, type InboxView as View } from '@/lib/inbox/types'
import { PageBody, PageHero } from '@/components/app/page-hero'
import { InboxView } from '@/components/inbox/inbox-view'
import { StartReview } from '@/components/inbox/start-review'
import { Card } from '@/components/ui/card'

export const metadata: Metadata = { title: 'Alerts' }

export default async function Inbox({ searchParams }: { searchParams: Promise<{ offset?: string; run?: string }> }) {
  const owner = await verifiedUser()
  if (!owner) redirect('/login')
  await requireSetup(owner.id)
  const params = await searchParams
  const offset = Math.max(0, Math.floor(Number(params.offset) || 0))
  const [reply, data] = await Promise.all([inboxRequest(owner.id, 'GET', String(offset)), planningData(owner.id).catch(() => null)])
  const r = data?.report
  const short = !!r && r.opening !== null && (r.opening < r.floor || r.crossing !== null)
  const view = reply.status === 200 ? (reply.body as View) : null
  const waiting = view?.runs.filter(needsDecision).length ?? 0

  return (
    <div className="flex min-h-screen flex-col">
      <PageHero
        current="inbox"
        mood={short ? 'alert' : 'calm'}
        owner={owner.id}
        overlap={false}
        title="Alerts"
        lead={
          view
            ? waiting === 0 ? 'All caught up.' : `${waiting} waiting for you.`
            : 'Things to check or decide.'
        }
      >
        <StartReview disabled={!view} short={short} />
      </PageHero>
      <PageBody overlap={false} className="pt-10">
        {view ? (
          <InboxView view={view} offset={offset} initial={params.run} />
        ) : (
          <Card className="max-w-xl p-7">
            <h2 className="type-h2 m-0">Alerts aren&rsquo;t available</h2>
            <p className="mt-2 mb-0 text-base text-slate">
              {(reply.body as { error?: string }).error ?? 'The agent service isn’t responding.'} Home, Plan and Settings still work.
            </p>
          </Card>
        )}
      </PageBody>
    </div>
  )
}
