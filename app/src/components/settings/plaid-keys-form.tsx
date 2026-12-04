'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { CheckboxField, Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { post } from './api'

export function PlaidKeysForm({ onSaved, note }: { onSaved?: () => void; note?: string }) {
  const id = useId()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setMessage(null)
    const result = await post('settings', {
      action: 'plaid-key',
      clientId: data.get('clientId'),
      secret: data.get('secret'),
      environment: data.get('environment'),
      remember: data.has('remember'),
    })
    setBusy(false)
    if (!result.ok) {
      setMessage({ text: result.error, error: true })
      return
    }
    form.reset()
    setMessage({ text: 'Keys saved.' })
    onSaved?.()
    router.refresh()
  }

  return (
    <form onSubmit={save} autoComplete="off" className="flex flex-col gap-4">
      <fieldset disabled={busy} className="m-0 flex flex-col gap-4 border-0 p-0">
        <div className="flex flex-wrap gap-3">
          <Field label="Client ID" htmlFor={id + 'cid'}>
            <Input id={id + 'cid'} name="clientId" maxLength={256} required />
          </Field>
          <Field label="Secret" htmlFor={id + 'sec'}>
            <Input id={id + 'sec'} name="secret" type="password" maxLength={1024} required />
          </Field>
        </div>
        <Field label="Environment" htmlFor={id + 'env'} hint="Sandbox keys only work with Sandbox." className="flex-none">
          <Select id={id + 'env'} name="environment" className="max-w-80">
            <option value="sandbox">Sandbox (test data)</option>
            <option value="production">Production (real bank)</option>
          </Select>
        </Field>
        <CheckboxField name="remember" title="Keep these keys on this device" hint="If off, you'll enter them again after MintSage restarts." />
        {note && <p className="lbl m-0">{note}</p>}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="submit" variant="primary" aria-busy={busy}>
            {busy ? 'Saving…' : 'Save keys'}
          </Button>
          <span role="status" className={message?.error ? 'text-sm text-danger' : 'text-sm text-ink'}>
            {message?.text}
          </span>
        </div>
      </fieldset>
    </form>
  )
}
