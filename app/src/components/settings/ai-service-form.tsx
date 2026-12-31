'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { post } from './api'

type Status = { text: string; error?: boolean } | null

export function AiServiceForm({
  initialModel,
  mode,
  skip,
  onSaved,
}: {
  initialModel: string
  mode: 'setup' | 'settings'
  skip?: ReactNode
  onSaved?: () => void
}) {
  const id = useId()
  const router = useRouter()
  const [saved, setSaved] = useState(initialModel)
  const [model, setModel] = useState(initialModel)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'forget' | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const dirty = model.trim() !== saved || !!key

  async function save() {
    const name = model.trim()
    if (!name) {
      setStatus({ text: `Enter the exact model name from Google.`, error: true })
      return false
    }
    if (key) {
      const stored = await post('settings', { action: 'key', provider: 'gemini', value: key.trim(), remember: true })
      if (!stored.ok) {
        setStatus({ text: stored.error, error: true })
        return false
      }
      setKey('')
    }
    const result = await post('settings', { action: 'ai-settings', provider: 'gemini', model: name })
    if (!result.ok) {
      setStatus({ text: result.error, error: true })
      return false
    }
    setSaved(name)
    return true
  }

  async function test() {
    const started = performance.now()
    const result = await post('settings', { action: 'test' })
    const seconds = ((performance.now() - started) / 1000).toFixed(1)
    if (result.ok) {
      setStatus({ text: `Works. Answered in ${seconds} s.` })
      return true
    }
    setStatus({ text: 'Gemini didn’t answer. Check the model name and Google API key.', error: true })
    return false
  }

  async function run(kind: 'save' | 'test' | 'both') {
    setBusy(kind === 'test' ? 'test' : 'save')
    setStatus(null)
    try {
      if (kind !== 'test' && !(await save())) return
      if (kind === 'save') setStatus({ text: 'AI settings saved.' })
      const passed = kind === 'save' ? true : await test()
      if (passed && kind === 'both') onSaved?.()
      if (kind !== 'save' || passed) router.refresh()
    } finally {
      setBusy(null)
    }
  }

  async function forget() {
    setBusy('forget')
    const result = await post('settings', { action: 'forget', provider: 'gemini' })
    setBusy(null)
    setStatus(result.ok ? { text: `Saved Google key removed.` } : { text: result.error, error: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate">Google Gemini receives your questions and relevant financial data.
        {' '}<a className="underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Get a Google API key</a>.
      </p>
      <div className="flex flex-wrap gap-3">
        <Field
          label="Model"
          htmlFor={id + 'model'}
          hint={mode === 'settings' ? `The exact model name from Google` : undefined}
        >
          <Input id={id + 'model'} value={model} placeholder="gemini-3.5-flash" onChange={(e) => setModel(e.target.value)} maxLength={150} />
        </Field>
        <Field label="Gemini API key" htmlFor={id + 'key'} hint={mode === 'settings' ? `Stored encrypted when entered here` : undefined}>
          <Input id={id + 'key'} type="password" autoComplete="off" placeholder="Leave blank to use the configured key" value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
      </div>
      <p className="text-sm text-slate">MintSage encrypts saved credentials in the database.</p>
      <div className="flex flex-wrap items-center gap-2.5">
        {mode === 'setup' ? (
          <Button variant="primary" onClick={() => run('both')} disabled={!!busy} aria-busy={busy === 'save'}>
            {busy ? 'Testing…' : 'Test and save'}
          </Button>
        ) : (
          <>
            {/* A changed model must pass a test before Home opens again, so save and test together. */}
            <Button variant="primary" onClick={() => run('both')} disabled={!!busy || !dirty} aria-busy={busy === 'save'}>
              {busy === 'save' ? 'Saving and testing…' : 'Save and test'}
            </Button>
            <Button onClick={() => run('test')} disabled={!!busy || dirty || !saved} aria-busy={busy === 'test'}>
              {busy === 'test' ? 'Testing…' : 'Test connection'}
            </Button>
            <Button variant="text" onClick={forget} disabled={!!busy}>
              Forget key
            </Button>
          </>
        )}
        {skip}
        <span role="status" className={cn('text-sm', status?.error ? 'text-danger' : 'text-ink')}>
          {status?.text}
        </span>
      </div>
    </div>
  )
}
