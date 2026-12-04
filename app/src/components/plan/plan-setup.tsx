'use client'

import Link from 'next/link'
import { useId, useState, type FormEvent } from 'react'
import { planSchema, type Account, type Plan } from '@/lib/planning/types'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { usePlanActions } from './use-plan-actions'

export type StepId = 'balances' | 'payday' | 'bills' | 'budgets' | 'cushion'

type Question = { key: string; ask: string; type: 'number' | 'date' | 'text' | 'select' | 'account'; options?: [string, string][]; preset?: string }

const repeats: [string, string][] = [
  ['monthly', 'Every month'],
  ['biweekly', 'Every 2 weeks'],
  ['weekly', 'Every week'],
  ['yearly', 'Every year'],
  ['once', 'Just once'],
]
const scheduled: Question[] = [
  { key: 'amount', ask: 'How much is each payment?', type: 'number' },
  { key: 'date', ask: 'When is the next one?', type: 'date' },
  { key: 'frequency', ask: 'How often does it repeat?', type: 'select', options: repeats },
  { key: 'accountId', ask: 'Which account does it use?', type: 'account' },
]

const FLOWS: Record<Exclude<StepId, 'balances'>, { title: string; questions: Question[] }> = {
  payday: { title: 'Add a payday', questions: [{ key: 'name', ask: 'What do you call this income?', type: 'text', preset: 'Paycheck' }, ...scheduled] },
  bills: {
    title: 'Add a bill',
    questions: [
      { key: 'name', ask: 'Who bills you?', type: 'text' },
      { key: 'category', ask: 'Which category fits?', type: 'select', options: [
        ['RENT_AND_UTILITIES', 'Rent and utilities'],
        ['GENERAL_SERVICES', 'Services, insurance, phone'],
        ['ENTERTAINMENT', 'Streaming and entertainment'],
        ['MEDICAL', 'Health'],
        ['TRANSPORTATION', 'Transport'],
        ['GENERAL_MERCHANDISE', 'Shopping'],
      ] },
      ...scheduled,
    ],
  },
  budgets: {
    title: 'Add a budget',
    questions: [
      { key: 'category', ask: 'Which category do you want to budget?', type: 'select', options: [
        ['FOOD_AND_DRINK', 'Food and drink'],
        ['GENERAL_MERCHANDISE', 'Shopping'],
        ['TRANSPORTATION', 'Transport'],
        ['ENTERTAINMENT', 'Entertainment'],
        ['PERSONAL_CARE', 'Personal care'],
        ['TRAVEL', 'Travel'],
      ] },
      { key: 'limit', ask: 'What monthly limit?', type: 'number' },
    ],
  },
  cushion: { title: 'Choose your safety buffer', questions: [{ key: 'floor', ask: 'How much cash do you always want left in checking?', type: 'number', preset: '500' }] },
}

const LABELS: Record<StepId, string> = {
  balances: 'enter what’s in checking today',
  payday: 'add your payday',
  bills: 'add your regular bills',
  budgets: 'set a monthly budget',
  cushion: 'choose your safety buffer. $500 is the default',
}

function Guided({ step, plan, accounts, revision, onClose }: { step: Exclude<StepId, 'balances'>; plan: Plan; accounts: Account[]; revision: number; onClose: () => void }) {
  const id = useId()
  const flow = FLOWS[step]
  const cash = accounts.filter((a) => a.currency === 'USD' && a.kind === 'cash').map((a) => [a.id, a.name] as [string, string])
  const [answers, setAnswers] = useState<string[]>([])
  const [message, setMessage] = useState('')
  const { save, busy, error } = usePlanActions(revision)
  const current = flow.questions[answers.length]

  function next(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const value = String(new FormData(e.currentTarget).get('reply') ?? '').trim()
    if (value) setAnswers([...answers, value])
  }

  async function confirm() {
    const values = Object.fromEntries(flow.questions.map((q, i) => [q.key, q.type === 'number' ? Number(answers[i]) : answers[i]]))
    const recordId = crypto.randomUUID()
    let candidate: unknown
    if (step === 'cushion') candidate = { ...plan, floor: values.floor }
    else if (step === 'budgets') candidate = { ...plan, budgets: [...plan.budgets, { ...values, id: recordId, detail: '' }] }
    else
      candidate = {
        ...plan,
        schedules: [
          ...plan.schedules,
          { ...values, id: recordId, kind: step === 'payday' ? 'income' : 'bill', category: values.category ?? 'INCOME', merchant: values.name, detail: '', active: true },
        ],
      }
    const parsed = planSchema.safeParse(candidate)
    if (!parsed.success) {
      setMessage(parsed.error.issues[0].message)
      return
    }
    if (await save(parsed.data)) onClose()
  }

  const show = (q: Question, v: string) =>
    q.type === 'account' ? cash.find(([k]) => k === v)?.[1] ?? v : q.type === 'select' ? q.options?.find(([k]) => k === v)?.[1] ?? v : q.type === 'number' ? '$' + Number(v).toLocaleString('en-US') : v

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-paper p-4" role="group" aria-labelledby={id + 'h'}>
      <div id={id + 'h'} className="type-h3">
        {flow.title}
      </div>
      {answers.length > 0 && (
        <dl className="m-0 grid gap-1 text-sm">
          {answers.map((v, i) => (
            <div key={flow.questions[i].key} className="flex flex-wrap gap-x-2">
              <dt className="text-slate">{flow.questions[i].ask}</dt>
              <dd className="m-0 font-medium">{show(flow.questions[i], v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {current ? (
        current.type === 'account' && !cash.length ? (
          <p className="m-0 text-sm">
            First add a cash account. <Link href="?edit=accounts#manage">Enter balances</Link>
          </p>
        ) : (
          <form key={step + current.key} onSubmit={next} className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
              <label htmlFor={id + current.key} className="text-sm font-medium">
                {current.ask}
              </label>
              {current.type === 'select' || current.type === 'account' ? (
                <Select id={id + current.key} name="reply" required>
                  {(current.type === 'account' ? cash : current.options!).map(([k, name]) => (
                    <option key={k} value={k}>
                      {name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input id={id + current.key} name="reply" required autoFocus type={current.type} step={current.type === 'number' ? '0.01' : undefined} min={current.type === 'number' ? '0' : undefined} defaultValue={current.preset} />
              )}
            </div>
            <Button type="submit" variant="primary">
              Continue
            </Button>
          </form>
        )
      ) : (
        <div>
          <Button variant="primary" onClick={confirm} disabled={busy} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save to plan'}
          </Button>
        </div>
      )}
      {(message || error) && (
        <p role="alert" className="m-0 text-sm text-danger">
          {message || error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {answers.length > 0 && (
          <Button size="sm" variant="text" onClick={() => setAnswers(answers.slice(0, -1))} disabled={busy}>
            Back
          </Button>
        )}
        <Button size="sm" variant="text" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** "Plan setup: 4 of 5" with the next missing step and a short guided flow for it. */
export function PlanSetup({ steps, plan, accounts, revision }: { steps: Record<StepId, boolean>; plan: Plan; accounts: Account[]; revision: number }) {
  const [open, setOpen] = useState(false)
  const order: StepId[] = ['balances', 'payday', 'bills', 'budgets', 'cushion']
  const done = order.filter((s) => steps[s]).length
  const next = order.find((s) => !steps[s])
  if (!next) return null
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-white px-6 py-4 shadow-[0_1px_2px_rgba(5,6,9,.06)]">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="flex flex-[1_1_260px] flex-col gap-2.5">
          <div className="text-sm font-medium">
            Plan setup: <span className="num">{done} of 5</span>
          </div>
          <Progress value={done / 5} label="Plan setup progress" />
        </div>
        <span className="flex-[1_1_260px] text-sm text-slate">
          {done === 4 ? 'Last step' : 'Next step'}: {LABELS[next]}.
        </span>
        {next === 'balances' ? (
          <Button asChild variant="primary">
            <Link href="?edit=accounts#manage" scroll={false}>
              Enter balances
            </Link>
          </Button>
        ) : (
          !open && (
            <Button variant="primary" onClick={() => setOpen(true)}>
              {FLOWS[next].title}
            </Button>
          )
        )}
      </div>
      {open && next !== 'balances' && <Guided step={next} plan={plan} accounts={accounts} revision={revision} onClose={() => setOpen(false)} />}
    </div>
  )
}
