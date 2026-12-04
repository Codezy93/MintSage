'use client'

import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { LocalTime } from '@/components/app/local-time'
import { RefreshIcon } from '@/components/app/icons'
import { useBankLink } from '@/components/bank/use-bank-link'
import { post } from '@/components/settings/api'
import { PlaidKeysForm } from '@/components/settings/plaid-keys-form'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { CheckboxField } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { PROVIDERS } from '@/lib/ai/providers'
import { cn } from '@/lib/utils'

function Dot({ done, n }: { done: boolean; n: number }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-9 flex-none items-center justify-center rounded-full font-display font-medium',
        done ? 'bg-mint text-white' : 'border-2 border-field bg-white text-slate'
      )}
    >
      {done ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      ) : (
        n
      )}
    </span>
  )
}

function Row({ done, n, children }: { done: boolean; n: number; children: ReactNode }) {
  return (
    <div className="flex items-start gap-[18px] border-t border-hairline py-[18px]">
      <Dot done={done} n={n} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function Status({ message }: { message: { text: string; error?: boolean } | null }) {
  return (
    <span role="status" className={cn('text-sm', message?.error ? 'text-danger' : 'text-ink')}>
      {message?.text}
    </span>
  )
}

export function BankSettings(props: {
  keys: boolean
  linked: boolean
  connected: boolean
  institution: string | null
  accounts: string
  periodic: boolean
  lastSync: string | null
  count: number
}) {
  const router = useRouter()
  const [periodic, setPeriodic] = useState(props.periodic)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const [remember, setRemember] = useState(true)
  const link = useBankLink({ remember, onLinked: () => router.refresh() })

  async function update() {
    setBusy(true)
    setMessage(null)
    const result = await post('sync')
    setBusy(false)
    setMessage(result.ok ? { text: 'Bank updated.' } : { text: result.error, error: true })
    if (result.ok) router.refresh()
  }

  async function toggle(next: boolean) {
    setPeriodic(next)
    const result = await post('settings', { action: 'bank-updates', enabled: next })
    if (!result.ok) {
      setPeriodic(!next)
      setMessage({ text: result.error, error: true })
    }
  }

  return (
    <Card aria-labelledby="bank-h" className="flex flex-col gap-1 p-7">
      <div className="pb-3.5">
        <CardTitle id="bank-h">Bank</CardTitle>
      </div>

      <Row done={props.keys} n={1}>
        <div className="flex flex-col gap-2.5">
          <div>
            <div className="type-h3">Plaid keys</div>
            <div className="lbl mt-1">{props.keys ? 'Saved' : 'Not added yet. Bank linking needs them.'}</div>
          </div>
          <details className="disclosure" open={!props.keys || undefined}>
            <summary>{props.keys ? 'Change keys' : 'Add keys'}</summary>
            <div className="pt-1">
              <PlaidKeysForm note="From your Plaid dashboard. Changing them doesn't unlink your bank." />
            </div>
          </details>
        </div>
      </Row>

      <Row done={props.connected} n={2}>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="type-h3">Linked bank</div>
              <div className="lbl mt-1">
                {props.connected
                  ? [props.institution, props.accounts].filter(Boolean).join(' · ') || 'Connected'
                  : props.linked
                    ? 'The saved connection needs relinking.'
                    : 'Not linked yet.'}
              </div>
            </div>
            <Button variant={props.connected ? 'outline' : 'primary'} onClick={link.start} disabled={!props.keys || link.busy} aria-busy={link.busy}>
              {link.phase === 'opening' ? 'Opening Plaid…' : link.busy ? 'Saving…' : props.linked ? 'Reconnect' : 'Link a bank'}
            </Button>
          </div>
          {!props.connected && (
            <CheckboxField
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              title="Remember this bank on this device"
              hint="If off, you may need to reconnect after MintSage restarts."
            />
          )}
          {link.error && (
            <p role="alert" className="m-0 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
              {link.error}
            </p>
          )}
        </div>
      </Row>

      <Row done={!!props.lastSync} n={3}>
        <div className="flex flex-col gap-3.5">
          <div>
            <div className="type-h3">Transactions</div>
            <div className="lbl mt-1">
              {props.lastSync ? (
                <>
                  Last updated <LocalTime iso={props.lastSync} /> · <span className="num">{props.count.toLocaleString('en-US')}</span> transactions saved
                </>
              ) : props.count ? (
                <>
                  <span className="num">{props.count.toLocaleString('en-US')}</span> transactions saved
                </>
              ) : (
                'Nothing saved yet.'
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <Button variant="primary" onClick={update} disabled={!props.connected || busy} aria-busy={busy}>
              <RefreshIcon />
              {busy ? 'Updating…' : 'Update now'}
            </Button>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
              <Switch checked={periodic} onCheckedChange={toggle} disabled={!props.linked} aria-label="Update every hour" />
              Update every hour while MintSage is open
            </label>
            <Status message={message} />
          </div>
          {!props.connected && props.count > 0 && <p className="lbl m-0">Reconnect to get new transactions.</p>}
        </div>
      </Row>
    </Card>
  )
}

function Confirm({
  id,
  title,
  children,
  action,
  onCancel,
  onConfirm,
  busy,
}: {
  id: string
  title: string
  children: ReactNode
  action: string
  onCancel: () => void
  onConfirm: () => void
  busy: boolean
}) {
  return (
    <div role="alertdialog" aria-labelledby={id} className="flex flex-col gap-3 rounded-lg bg-danger-soft p-4">
      <div id={id} className="text-base font-semibold">
        {title}
      </div>
      <p className="m-0 text-sm leading-normal">{children}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={onConfirm} disabled={busy} aria-busy={busy}>
          {busy ? 'Working…' : action}
        </Button>
      </div>
    </div>
  )
}

export function RemoveAccess({ linked, institution, accounts, count }: { linked: boolean; institution: string | null; accounts: string; count: number }) {
  const router = useRouter()
  const [confirm, setConfirm] = useState<'bank' | 'keys' | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)
  const name = institution ?? 'your bank'

  async function disconnect() {
    setBusy(true)
    const result = await post('settings', { action: 'disconnect' })
    setBusy(false)
    setConfirm(null)
    setMessage(result.ok ? { text: 'Bank disconnected. Setup opens until you link a bank again.' } : { text: result.error, error: true })
    if (result.ok) router.refresh()
  }

  async function deleteKeys() {
    setBusy(true)
    const results = await Promise.all([
      post('settings', { action: 'forget-plaid-key' }),
      ...PROVIDERS.filter((p) => p.needsKey).map((p) => post('settings', { action: 'forget', provider: p.id })),
    ])
    const failed = results.find((r) => !r.ok)
    setBusy(false)
    setConfirm(null)
    setMessage(failed && !failed.ok ? { text: failed.error, error: true } : { text: 'Saved keys deleted.' })
    router.refresh()
  }

  return (
    <Card aria-labelledby="dz-h" className="flex flex-col gap-4 border-danger-edge p-7">
      <CardTitle id="dz-h" className="text-danger">
        Remove access
      </CardTitle>
      {linked && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex-[1_1_300px]">
              <div className="text-base font-medium">Disconnect bank</div>
              <div className="lbl">Stops updates from {name}. Your saved transactions stay.</div>
            </div>
            <Button variant="danger" onClick={() => setConfirm('bank')} aria-expanded={confirm === 'bank'}>
              Disconnect bank…
            </Button>
          </div>
          {confirm === 'bank' && (
            <Confirm id="cb-h" title={`Disconnect ${name}?`} action="Disconnect bank" busy={busy} onCancel={() => setConfirm(null)} onConfirm={disconnect}>
              MintSage stops updating {accounts || 'these accounts'} and turns off hourly updates. Your{' '}
              {count ? count.toLocaleString('en-US') + ' ' : ''}saved transactions stay. To reconnect, link the bank again in Plaid.
            </Confirm>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-[1_1_300px]">
          <div className="text-base font-medium">Delete saved keys</div>
          <div className="lbl">Deletes the Plaid and AI keys saved on this computer.</div>
        </div>
        <Button variant="danger" onClick={() => setConfirm('keys')} aria-expanded={confirm === 'keys'}>
          Delete keys…
        </Button>
      </div>
      {confirm === 'keys' && (
        <Confirm id="ck-h" title="Delete your Plaid and AI keys?" action="Delete keys" busy={busy} onCancel={() => setConfirm(null)} onConfirm={deleteKeys}>
          Bank updates and online AI stop, and Setup opens until you enter the keys again. This can&rsquo;t be undone.
        </Confirm>
      )}
      <Status message={message} />
    </Card>
  )
}
