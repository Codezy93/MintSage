'use client'
import { useState } from 'react'
import { planSchema, type Plan, type Account } from '@/lib/planning/types'

type Question = [string, string, string, string[]?]
const amount: Question = [
  'amount',
  'How much is each payment in USD?',
  'number',
]
const scheduled: Question[] = [
  amount,
  ['date', 'When is the next payment?', 'date'],
  [
    'frequency',
    'How often does it repeat?',
    'select',
    ['once', 'weekly', 'biweekly', 'monthly', 'yearly'],
  ],
]
const flows: Record<string, Question[]> = {
  'Cash floor': [
    [
      'floor',
      'How much cash would you like to keep available in USD?',
      'number',
    ],
  ],
  Payday: [['name', 'What do you call this income?', 'text'], ...scheduled],
  'Recurring bill': [
    ['name', 'Who bills you?', 'text'],
    ['category', 'Which Plaid category describes this bill?', 'text'],
    ...scheduled,
  ],
  Budget: [
    ['category', 'Which category would you like to budget for?', 'text'],
    ['limit', 'What monthly limit would you like in USD?', 'number'],
  ],
  'Savings goal': [
    ['name', 'What are you saving for?', 'text'],
    ['target', 'How much do you want to save in USD?', 'number'],
    ['deadline', 'By what date?', 'date'],
    ['saved', 'How much have you saved already in USD?', 'number'],
    ['contribution', 'How much will you set aside monthly in USD?', 'number'],
    ['next', 'When will your next contribution be?', 'date'],
  ],
}
export function Onboarding({
  plan,
  accounts,
  save,
  busy,
}: {
  plan: Plan
  accounts: Account[]
  save: (p: Plan) => Promise<boolean>
  busy: boolean
}) {
  const [topic, choose] = useState(''),
    [answers, setAnswers] = useState<string[]>([]),
    [message, setMessage] = useState('')
  const schedule = topic === 'Payday' || topic === 'Recurring bill'
  const choices = [
    ...new Map(
      accounts
        .filter((a) => a.currency === 'USD' && a.kind === 'cash')
        .map((a) => [a.id, a.name])
    ).entries(),
  ]
  const questions: Question[] = topic
    ? [
        ...flows[topic],
        ...(schedule
          ? [
              [
                'accountId',
                'Which cash account should I use?',
                'account',
              ] as Question,
            ]
          : []),
      ]
    : []
  const current = questions[answers.length]
  const reset = () => {
    choose('')
    setAnswers([])
  }
  async function confirm() {
    const values = Object.fromEntries(
      questions.map(([key, , type], i) => [
        key,
        type === 'number' ? Number(answers[i]) : answers[i],
      ])
    )
    const id = crypto.randomUUID()
    const group = schedule
      ? 'schedules'
      : topic === 'Budget'
        ? 'budgets'
        : 'goals'
    const record = schedule
      ? {
          ...values,
          id,
          kind: topic === 'Payday' ? 'income' : 'bill',
          category: values.category ?? 'INCOME',
          merchant: values.name,
          detail: '',
          active: true,
        }
      : { ...values, id, detail: '' }
    const parsed = planSchema.safeParse(
      topic === 'Cash floor'
        ? { ...plan, floor: values.floor }
        : { ...plan, [group]: [...plan[group], record] }
    )
    if (!parsed.success) {
      setMessage(parsed.error.issues[0].message)
      return
    }
    if (await save(parsed.data)) {
      reset()
      setMessage('Saved. What would you like to set up next?')
    }
  }
  return (
    <details
      id="guided-setup"
      open={
        (plan.schedules.length === 0 &&
          plan.budgets.length === 0 &&
          plan.goals.length === 0) ||
        undefined
      }
      className="rounded-xl border p-4"
    >
      <summary>Guided plan setup</summary>
      {message && <p role="status">{message}</p>}
      {!topic ? (
        <>
          <p>What would you like to set up?</p>
          {Object.keys(flows).map((t) => (
            <button
              className="m-1 rounded border px-2"
              key={t}
              onClick={() => {
                choose(t)
                setMessage('')
              }}
            >
              {t}
            </button>
          ))}
        </>
      ) : (
        <>
          <h3 className="font-semibold">{topic}</h3>
          {answers.map((v, i) => (
            <p key={questions[i][0]}>
              {questions[i][1]}{' '}
              <strong>
                {questions[i][2] === 'account'
                  ? choices.find(([id]) => id === v)?.[1]
                  : v}
              </strong>
            </p>
          ))}
          {current ? (
            <form
              key={topic + current[0]}
              onSubmit={(e) => {
                e.preventDefault()
                const value = String(
                  new FormData(e.currentTarget).get('reply') ?? ''
                ).trim()
                if (value) setAnswers([...answers, value])
              }}
            >
              <label>
                {current[1]}{' '}
                {current[2] === 'select' || current[2] === 'account' ? (
                  <select name="reply" required>
                    {(current[2] === 'account'
                      ? choices
                      : current[3]!.map((v) => [v, v])
                    ).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="border"
                    required
                    name="reply"
                    type={current[2]}
                    step={current[2] === 'number' ? '0.01' : undefined}
                  />
                )}
              </label>
              {current[2] === 'account' && !choices.length ? (
                <p>Add a USD cash account in Accounts and valuations below.</p>
              ) : (
                <button className="m-2 underline">Continue</button>
              )}
            </form>
          ) : (
            <button disabled={busy} className="m-2 underline" onClick={confirm}>
              Confirm all answers and save
            </button>
          )}
          {answers.length > 0 && (
            <button
              disabled={busy}
              className="m-2 underline"
              onClick={() => {
                setMessage('')
                setAnswers(answers.slice(0, -1))
              }}
            >
              Back
            </button>
          )}
          <button
            disabled={busy}
            onClick={() => {
              reset()
              setMessage('')
            }}
          >
            Cancel
          </button>
        </>
      )}
    </details>
  )
}
