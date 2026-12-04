'use client'

import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { useBankLink } from '@/components/bank/use-bank-link'
import { AiServiceForm } from '@/components/settings/ai-service-form'
import { PlaidKeysForm } from '@/components/settings/plaid-keys-form'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CheckboxField } from '@/components/ui/field'
import { cn } from '@/lib/utils'

type StepId = 'keys' | 'bank' | 'ai'

function Step({
  id,
  n,
  title,
  sub,
  done,
  locked,
  open,
  onToggle,
  status,
  children,
}: {
  id: StepId
  n: number
  title: string
  sub: ReactNode
  done: boolean
  locked?: boolean
  open: boolean
  onToggle: () => void
  status?: string
  children: ReactNode
}) {
  const active = open || done
  return (
    <section aria-labelledby={id + '-h'} className={cn('min-w-0 rounded-xl border border-edge bg-white', locked && 'opacity-70')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id + '-body'}
        onClick={onToggle}
        disabled={locked}
        className="flex w-full cursor-pointer items-center gap-[18px] rounded-xl border-0 bg-transparent px-6 py-[22px] text-left text-inherit hover:bg-[#fafafb] disabled:cursor-not-allowed"
      >
        <span
          aria-hidden="true"
          className={cn(
            'flex size-10 flex-none items-center justify-center rounded-full border-2 font-display font-medium',
            active ? 'border-mint bg-mint text-white' : 'border-field bg-white text-slate'
          )}
        >
          {done ? '✓' : n}
        </span>
        <span className="min-w-0 flex-1">
          <span id={id + '-h'} className="type-h2 block">
            {title}
          </span>
          <span className="lbl">{sub}</span>
        </span>
        <Badge tone={done ? 'done' : locked ? 'quiet' : 'attention'} className="px-3">
          {status ?? (done ? 'Done' : locked ? 'Needs step 1' : 'Missing')}
        </Badge>
      </button>
      {open && !locked && (
        <div id={id + '-body'} className="flex flex-col gap-4 px-[18px] pb-5 sm:pr-6 sm:pb-6 sm:pl-[82px]">
          {children}
        </div>
      )}
    </section>
  )
}

export function SetupSteps(props: {
  done: Record<StepId, boolean>
  keysSaved: boolean
  bankLinked: boolean
  bankConnected: boolean
  bankLine: string | null
  provider: string
  model: string
}) {
  const router = useRouter()
  const firstMissing: StepId | null = !props.done.keys ? 'keys' : !props.done.bank ? 'bank' : !props.done.ai ? 'ai' : null
  const [open, setOpen] = useState<StepId | null>(firstMissing)
  const [remember, setRemember] = useState(true)
  const link = useBankLink({ remember, onLinked: () => router.refresh() })
  const toggle = (id: StepId) => setOpen((current) => (current === id ? null : id))
  const advance = (from: StepId) => {
    const order: StepId[] = ['keys', 'bank', 'ai']
    const next = order.slice(order.indexOf(from) + 1).find((s) => !props.done[s])
    setOpen(next ?? null)
  }

  const bankDone = props.done.bank || link.phase === 'linked'
  const bankSub = props.bankConnected
    ? props.bankLine ?? 'Bank linked'
    : props.bankLinked
        ? 'The saved connection needs relinking'
        : 'Pick your bank in Plaid and sign in there'

  return (
    <>
      <Step
        id="keys"
        n={1}
        title="Add your Plaid keys"
        sub={props.keysSaved ? 'Saved. Open to replace them.' : 'From your Plaid dashboard, under Keys'}
        done={props.done.keys}
        open={open === 'keys'}
        onToggle={() => toggle('keys')}
      >
        <PlaidKeysForm onSaved={() => advance('keys')} />
      </Step>

      <Step
        id="bank"
        n={2}
        title="Link your bank"
        sub={link.phase === 'linked' ? (link.institution ? `${link.institution} linked` : 'Bank linked') : bankSub}
        done={bankDone}
        locked={!props.keysSaved && !props.done.bank}
        open={open === 'bank'}
        onToggle={() => toggle('bank')}
      >
        <p className="m-0 text-base leading-relaxed text-slate">
          You sign in inside Plaid&rsquo;s window.
        </p>
        <CheckboxField
          checked={remember}
          disabled={link.busy}
          onChange={(e) => setRemember(e.target.checked)}
          title="Remember this bank on this device"
          hint="If off, you may need to reconnect after MintSage restarts."
        />
        {link.error && (
          <p role="alert" className="m-0 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {link.error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" onClick={link.start} disabled={link.busy} aria-busy={link.busy}>
            {link.phase === 'opening'
              ? 'Opening Plaid…'
              : link.phase === 'saving'
                ? 'Saving…'
                : link.phase === 'syncing'
                  ? 'Loading transactions…'
                  : props.bankLinked
                    ? 'Link again'
                    : 'Link a bank'}
          </Button>
        </div>
      </Step>

      <Step
        id="ai"
        n={3}
        title="Choose an AI service"
        sub={props.done.ai ? `${props.model} answered its test` : props.model ? `${props.model} selected. Test it to finish.` : 'Answers questions and runs checks; it must pass a test'}
        done={props.done.ai}
        open={open === 'ai'}
        onToggle={() => toggle('ai')}
      >
        <AiServiceForm
          mode="setup"
          initialProvider={props.provider}
          initialModel={props.model}
          onSaved={() => setOpen(null)}
        />
      </Step>
    </>
  )
}
