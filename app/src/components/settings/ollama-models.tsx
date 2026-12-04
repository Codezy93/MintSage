'use client'

import { useCallback, useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'

type Installed = { name: string; size: number | null }
type Pull = { status: string; completed: number; total: number; error: string | null; done: boolean }
type Listing = { models: Installed[]; pulls: Record<string, Pull> }

const gb = (bytes: number | null) => (bytes ? `${(bytes / 1e9).toFixed(1)} GB` : '')

async function fetchListing(): Promise<Listing> {
  const res = await fetch('/api/local/models', { cache: 'no-store' })
  if (!res.ok) throw new Error()
  return res.json()
}

/** Pick an installed Ollama model, or download one with live progress and real errors. */
export function OllamaModels({ value, onChange }: { value: string; onChange: (model: string) => void }) {
  const id = useId()
  const [models, setModels] = useState<Installed[] | null>(null)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState('')
  const [pulling, setPulling] = useState<string | null>(null)
  const [progress, setProgress] = useState<Pull | null>(null)

  useEffect(() => {
    let alive = true
    fetchListing()
      .then((body) => alive && setModels(body.models))
      .catch(() => alive && setError('Can’t reach Ollama.'))
    return () => {
      alive = false
    }
  }, [])

  const poll = useCallback(async () => {
    if (!pulling) return
    const body = await fetchListing().catch(() => null)
    if (!body) return
    setModels(body.models)
    const state = body.pulls[pulling]
    if (state) setProgress(state)
    if (state?.error) {
      setError(state.error)
      setPulling(null)
    } else if (state?.done) {
      const installed = body.models.find((m) => m.name === pulling || m.name === pulling + ':latest')
      if (installed) onChange(installed.name)
      setPulling(null)
      setWanted('')
    }
  }, [pulling, onChange])

  useEffect(() => {
    if (!pulling) return
    const timer = setInterval(poll, 1500)
    return () => clearInterval(timer)
  }, [pulling, poll])

  async function download() {
    const name = wanted.trim()
    if (!name) return
    setError('')
    setProgress(null)
    const res = await fetch('/api/local/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: name }) }).catch(() => null)
    if (!res?.ok) {
      setError(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Couldn’t start the download.')
      return
    }
    setPulling(name)
  }

  const names = models?.map((m) => m.name) ?? []
  const pct = progress?.total ? progress.completed / progress.total : 0
  return (
    <div className="flex w-full flex-col gap-3">
      <Field label="Model" htmlFor={id + 'model'}>
        <Select id={id + 'model'} value={names.includes(value) ? value : ''} onChange={(e) => onChange(e.target.value)} disabled={!models}>
          <option value="" disabled>
            {models ? (models.length ? 'Choose a model' : 'None downloaded yet') : 'Loading…'}
          </option>
          {models?.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name} {gb(m.size) && `· ${gb(m.size)}`}
            </option>
          ))}
        </Select>
      </Field>
      <details className="disclosure" open={!!pulling || !!error || undefined}>
        <summary>Download a model</summary>
        <div className="flex flex-col gap-2 pt-1">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Name" htmlFor={id + 'pull'} hint="From ollama.com/library, e.g. qwen2.5:3b">
              <Input id={id + 'pull'} value={wanted} onChange={(e) => setWanted(e.target.value)} placeholder="qwen2.5:3b" disabled={!!pulling} />
            </Field>
            <Button onClick={download} disabled={!wanted.trim() || !!pulling} aria-busy={!!pulling}>
              {pulling ? 'Downloading…' : 'Download'}
            </Button>
          </div>
          {pulling && (
            <div role="status" className="flex flex-col gap-1.5">
              <Progress value={pct} label={`Downloading ${pulling}`} />
              <span className="lbl">
                {progress?.total ? `${Math.round(pct * 100)}% of ${gb(progress.total)}` : progress?.status ? progress.status[0].toUpperCase() + progress.status.slice(1) + '…' : 'Starting…'}
              </span>
            </div>
          )}
          {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
          <p className="lbl m-0">Pick 3B or larger. Tiny models give empty answers.</p>
        </div>
      </details>
    </div>
  )
}
