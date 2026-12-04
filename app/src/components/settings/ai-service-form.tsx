'use client'

import { useRouter } from 'next/navigation'
import { useId, useState, type ReactNode } from 'react'
import { PROVIDERS, provider as providerInfo, type ProviderId } from '@/lib/ai/providers'
import { Button } from '@/components/ui/button'
import { CheckboxField, Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { post } from './api'
import { OllamaModels } from './ollama-models'

type Status = { text: string; error?: boolean } | null

export function ProviderPicker({ value, onChange, min = 150 }: { value: ProviderId; onChange: (id: ProviderId) => void; min?: number }) {
  return (
    <div role="radiogroup" aria-label="AI service" className="grid gap-2.5" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))` }}>
      {PROVIDERS.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={p.id === value}
          onClick={() => onChange(p.id)}
          className={cn(
            'flex min-h-[68px] cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-edge bg-white px-4 py-3.5 text-left text-sm text-ink hover:border-stone',
            'aria-checked:border-2 aria-checked:border-mint aria-checked:px-[15px] aria-checked:py-[13px]'
          )}
        >
          <span className="text-base font-medium">{p.name}</span>
          <span className="lbl">{p.where}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Choose a provider and model, optionally store an API key, and test it.
 * `setup` shows "Test and save" with a skip slot; otherwise Save and Test are separate.
 */
export function AiServiceForm({
  initialProvider,
  initialModel,
  mode,
  skip,
  onSaved,
}: {
  initialProvider: string
  initialModel: string
  mode: 'setup' | 'settings'
  skip?: ReactNode
  onSaved?: () => void
}) {
  const id = useId()
  const router = useRouter()
  const start = providerInfo(initialProvider).id
  const [selected, setSelected] = useState<ProviderId>(start)
  const [saved, setSaved] = useState({ provider: start, model: initialModel })
  const [model, setModel] = useState(initialModel)
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(false)
  const [busy, setBusy] = useState<'save' | 'test' | 'forget' | null>(null)
  const [status, setStatus] = useState<Status>(null)
  const info = providerInfo(selected)
  const dirty = selected !== saved.provider || model.trim() !== saved.model || !!key

  function pick(next: ProviderId) {
    setSelected(next)
    setModel(next === saved.provider ? saved.model : '')
    setKey('')
    setRemember(false)
    setStatus(null)
  }

  async function save() {
    const name = model.trim()
    if (!name) {
      setStatus({ text: `Enter the exact model name from ${info.vendor}.`, error: true })
      return false
    }
    if (info.needsKey && key) {
      const stored = await post('settings', { action: 'key', provider: selected, value: key, remember })
      if (!stored.ok) {
        setStatus({ text: stored.error, error: true })
        return false
      }
      setKey('')
    }
    const result = await post('settings', { action: 'ai-settings', provider: selected, model: name })
    if (!result.ok) {
      setStatus({ text: result.error, error: true })
      return false
    }
    setSaved({ provider: selected, model: name })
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
    if (selected === 'ollama') {
      // Say what is actually wrong: not downloaded, or downloaded but not answering.
      const listing = (await fetch('/api/local/models', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { models?: { name: string }[] } | null
      const installed = listing?.models?.some((m) => m.name === model.trim())
      setStatus({
        text: !listing ? 'Can’t reach Ollama.' : installed ? 'The model didn’t answer. Try again, or pick a bigger model.' : 'That model isn’t downloaded. Download it below first.',
        error: true,
      })
    } else {
      setStatus({ text: `${info.name} didn’t answer. Check the model name and key.`, error: true })
    }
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
    const result = await post('settings', { action: 'forget', provider: selected })
    setBusy(null)
    setStatus(result.ok ? { text: `Saved ${info.vendor} key removed.` } : { text: result.error, error: true })
  }

  return (
    <div className="flex flex-col gap-4">
      <ProviderPicker value={selected} onChange={pick} min={mode === 'setup' ? 150 : 170} />
      <div className="flex flex-wrap gap-3">
        {selected === 'ollama' ? (
          <OllamaModels value={model} onChange={setModel} />
        ) : (
          <Field
            label="Model"
            htmlFor={id + 'model'}
            hint={mode === 'settings' ? `The exact model name from ${info.vendor}` : undefined}
          >
            <Input id={id + 'model'} value={model} placeholder={info.modelHint} onChange={(e) => setModel(e.target.value)} maxLength={150} />
          </Field>
        )}
        {info.needsKey && (
          <Field label="API key" htmlFor={id + 'key'} hint={mode === 'settings' ? `Sent only to ${info.vendor}` : undefined}>
            <Input id={id + 'key'} type="password" autoComplete="off" placeholder={info.keyHint} value={key} onChange={(e) => setKey(e.target.value)} />
          </Field>
        )}
      </div>
      {info.needsKey && (
        <CheckboxField
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          title="Keep my key on this device"
          hint="If off, you'll enter it again after MintSage restarts."
        />
      )}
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
            <Button onClick={() => run('test')} disabled={!!busy || dirty || !saved.model} aria-busy={busy === 'test'}>
              {busy === 'test' ? 'Testing…' : 'Test connection'}
            </Button>
            {info.needsKey && (
              <Button variant="text" onClick={forget} disabled={!!busy}>
                Forget key
              </Button>
            )}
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
