'use client'

import type { Finding } from '@/lib/planning/types'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { usePlanActions } from './use-plan-actions'

/** Unusual-spending candidates the investigator kept, with Confirm and Dismiss. */
export function ReviewPanel({ alerts, enabled, revision }: { alerts: Finding[]; enabled: boolean; revision: number }) {
  const { act, busy, error } = usePlanActions(revision)
  return (
    <Card aria-labelledby="rev-h" className="flex flex-col gap-3">
      <CardTitle id="rev-h">Spending review</CardTitle>
      <p className="lbl m-0">
        Sends dates, amounts and the type of signal for up to 20 queued charges to your AI service. Only findings it keeps show up here.
      </p>
      {!enabled ? (
        <p className="m-0 text-sm">Turn on unusual-spending review under Safety buffer and alerts to use this.</p>
      ) : (
        <>
          <div>
            <Button onClick={() => act({ action: 'investigate' })} disabled={busy} aria-busy={busy}>
              {busy ? 'Reviewing…' : 'Review queued charges'}
            </Button>
          </div>
          {alerts.length === 0 && <p className="lbl m-0">Nothing to check right now.</p>}
          <ul className="m-0 flex list-none flex-col p-0">
            {alerts.map((f) => (
              <li key={f.key} className="flex flex-col gap-2 border-t border-hairline py-3">
                <p className="m-0 text-base">{f.text}</p>
                <span className="lbl">
                  Based on {f.sources.length} {f.sources.length === 1 ? 'transaction' : 'transactions'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" disabled={busy} onClick={() => act({ action: 'decision', key: f.key, status: 'confirmed' })}>
                    Confirm
                  </Button>
                  <Button size="sm" disabled={busy} onClick={() => act({ action: 'decision', key: f.key, status: 'dismissed' })}>
                    Dismiss
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  )
}
