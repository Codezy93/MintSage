'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { dayAdd } from '@/lib/planning/calendar'
import { planSchema, type Account, type Context, type Plan } from '@/lib/planning/types'
import { categoryName, shortDate, usd } from '@/lib/ui/format'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Fields, opts, readFields, type FieldSpec } from './fields'
import { usePlanActions } from './use-plan-actions'
import { TABS, type Group, type Tab } from './tabs'

type RecordValue = Plan[Group][number]
type Linked = Pick<Context, 'accounts' | 'debts' | 'suggestions'>

const KINDS = { cash: 'Cash (checking, savings)', asset: 'Something you own', debt: 'Something you owe' }
const FREQUENCIES = { once: 'Once', weekly: 'Every week', biweekly: 'Every 2 weeks', monthly: 'Every month', yearly: 'Every year' }

function fieldsFor(group: Group, accounts: Account[]): FieldSpec[] {
  const usd = accounts.filter((a) => a.currency === 'USD')
  const choose = (kind?: Account['kind']): [string, string][] => usd.filter((a) => !kind || a.kind === kind).map((a) => [a.id, a.name])
  switch (group) {
    case 'accounts':
      return [
        { key: 'name', label: 'Account name' },
        { key: 'kind', label: 'Type', options: opts(KINDS) },
        { key: 'currency', label: 'Currency', hint: 'Three letters, like USD' },
        { key: 'current', label: 'Balance', type: 'number', nullable: true, hint: 'For debts, the amount owed' },
        { key: 'available', label: 'Available to spend', type: 'number', nullable: true, hint: 'Cash accounts only' },
        { key: 'valued', label: 'As of', type: 'date' },
      ]
    case 'schedules':
      return [
        { key: 'name', label: 'Name' },
        { key: 'kind', label: 'Type', options: opts({ bill: 'Bill', subscription: 'Subscription', income: 'Payday or income' }) },
        { key: 'accountId', label: 'Paid from or into', options: choose() },
        { key: 'amount', label: 'Amount', type: 'number' },
        { key: 'date', label: 'Next date', type: 'date' },
        { key: 'frequency', label: 'Repeats', options: opts(FREQUENCIES) },
        { key: 'category', label: 'Category', type: 'category', hint: 'Plaid category, like RENT_AND_UTILITIES' },
        { key: 'detail', label: 'Detailed category', type: 'category', hint: 'Optional' },
        { key: 'merchant', label: 'Name on bank statement', hint: 'Matches the bill to real charges' },
        { key: 'active', label: 'Include in plan', type: 'checkbox' },
      ]
    case 'budgets':
      return [
        { key: 'category', label: 'Category', type: 'category' },
        { key: 'detail', label: 'Detailed category', type: 'category', hint: 'Optional' },
        { key: 'limit', label: 'Monthly limit', type: 'number' },
      ]
    case 'goals':
      return [
        { key: 'name', label: 'What it’s for' },
        { key: 'target', label: 'Target', type: 'number' },
        { key: 'saved', label: 'Saved so far', type: 'number', hint: 'Set aside inside your cash accounts' },
        { key: 'contribution', label: 'Set aside each month', type: 'number' },
        { key: 'next', label: 'Next contribution', type: 'date' },
        { key: 'deadline', label: 'Reach it by', type: 'date' },
      ]
    case 'debts':
      return [
        { key: 'accountId', label: 'Debt', options: choose('debt') },
        { key: 'name', label: 'Lender, as it appears on payments' },
        { key: 'apr', label: 'Interest rate (APR %)', type: 'number', nullable: true },
        { key: 'minimum', label: 'Monthly payment', type: 'number', nullable: true },
        { key: 'due', label: 'Next payment date', type: 'date', nullable: true },
        { key: 'fee', label: 'Monthly fee', type: 'number' },
        { key: 'extra', label: 'Extra each month', type: 'number' },
      ]
  }
}

function describe(group: Group, r: RecordValue): { title: string; detail: string } {
  switch (group) {
    case 'accounts': {
      const a = r as Plan['accounts'][number]
      return { title: a.name, detail: `${a.source === 'plaid' ? 'Linked' : 'Entered by you'} · ${a.current === null ? 'balance unknown' : usd(a.current)} · as of ${shortDate(a.valued)}` }
    }
    case 'schedules': {
      const s = r as Plan['schedules'][number]
      return { title: s.name, detail: `${s.kind === 'income' ? '+' : '−'}${usd(s.amount)} · ${FREQUENCIES[s.frequency].toLowerCase()} · next ${shortDate(s.date)}${s.active ? '' : ' · paused'}` }
    }
    case 'budgets': {
      const b = r as Plan['budgets'][number]
      return { title: categoryName(b.category) + (b.detail ? ' · ' + categoryName(b.detail) : ''), detail: `${usd(b.limit)} a month` }
    }
    case 'goals': {
      const g = r as Plan['goals'][number]
      return { title: g.name, detail: `${usd(g.saved)} of ${usd(g.target)} · ${usd(g.contribution)} a month` }
    }
    case 'debts': {
      const d = r as Plan['debts'][number]
      return { title: d.name, detail: `${d.apr === null ? 'rate unknown' : d.apr + '% APR'} · ${d.minimum === null ? 'payment unknown' : usd(d.minimum) + ' a month'}` }
    }
  }
}

function Editor({ group, plan, linked, today, save, busy, empty }: { group: Group; plan: Plan; linked: Linked; today: string; save: (p: Plan) => Promise<boolean>; busy: boolean; empty: string }) {
  const [draft, setDraft] = useState<RecordValue | null>(null)
  const [error, setError] = useState('')
  const [formKey, setFormKey] = useState(0)
  const accounts = [...new Map([...linked.accounts, ...plan.accounts].map((a) => [a.id, a])).values()]
  const fields = fieldsFor(group, accounts)
  const defaults = {
    id: '',
    source: 'manual',
    kind: group === 'schedules' ? 'bill' : 'cash',
    currency: 'USD',
    valued: today,
    fee: 0,
    extra: 0,
    active: true,
    date: dayAdd(today, 1),
    next: dayAdd(today, 1),
    frequency: 'monthly',
    saved: 0,
    contribution: 0,
  }
  const suggestions = group === 'accounts' ? linked.accounts : group === 'debts' ? linked.debts : group === 'schedules' ? linked.suggestions : []
  const rows = [...new Map([...suggestions, ...plan[group]].map((r) => [r.id, r])).values()]
  const owned = (r: RecordValue) => plan[group].some((s) => s.id === r.id)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const record = {
      ...defaults,
      ...draft,
      ...readFields(e.currentTarget, fields),
      ...(group === 'accounts' ? { source: 'manual', institutionTime: null } : {}),
      id: draft?.id ?? crypto.randomUUID(),
    }
    const next = planSchema.safeParse({ ...plan, [group]: [...plan[group].filter((r) => r.id !== record.id), record] })
    if (!next.success) {
      setError(next.error.issues.map((i) => (i.path.length > 2 ? fields.find((f) => f.key === i.path.at(-1))?.label ?? String(i.path.at(-1)) : 'Plan') + ': ' + i.message).join('. '))
      return
    }
    if (await save(next.data)) {
      setDraft(null)
      setError('')
      setFormKey((k) => k + 1)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {rows.length === 0 ? (
        <p className="lbl m-0">{empty}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((r) => {
            const { title, detail } = describe(group, r)
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-hairline py-2.5 text-sm">
                <span className="min-w-0 flex-[1_1_240px]">
                  <span className="font-medium">{title}</span>
                  <span className="lbl block">{owned(r) ? detail : 'Suggested from your bank · ' + detail}</span>
                </span>
                <Button
                  size="sm"
                  onClick={() => {
                    setDraft(r)
                    setError('')
                  }}
                >
                  {owned(r) ? 'Edit' : group === 'schedules' ? 'Review suggestion' : 'Enter by hand'}
                </Button>
                {owned(r) && (
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => save({ ...plan, [group]: plan[group].filter((s) => s.id !== r.id) })}>
                    Remove
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <form key={(draft?.id ?? 'new') + formKey} onSubmit={submit} className="flex flex-col gap-4 rounded-lg bg-paper p-4">
        <div className="type-h3">{draft ? (owned(draft) ? `Edit ${describe(group, draft).title}` : `Add ${describe(group, draft).title}`) : 'Add new'}</div>
        <Fields fields={fields} values={{ ...defaults, ...draft, ...(group === 'accounts' ? { source: 'manual' } : {}) }} />
        {error && (
          <p role="alert" className="m-0 text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2.5">
          <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
            {draft && owned(draft) ? 'Save changes' : 'Add to plan'}
          </Button>
          {draft && (
            <Button
              onClick={() => {
                setDraft(null)
                setError('')
              }}
            >
              Cancel
            </Button>
          )}
        </div>
      </form>
    </div>
  )
}

function CushionForm({ plan, save, busy }: { plan: Plan; save: (p: Plan) => Promise<boolean>; busy: boolean }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        void save({ ...plan, floor: Number(values.get('floor')), alerts: values.has('alerts') })
      }}
      className="flex flex-col gap-4"
    >
      <p className="m-0 text-base text-slate">The safety buffer is cash you always want left in checking. Plan warns you before the balance dips under it.</p>
      <Fields
        fields={[
          { key: 'floor', label: "Safety buffer", type: 'number', hint: '$500 is a common start' },
          { key: 'alerts', label: 'Review unusual spending after bank updates', type: 'checkbox' },
        ]}
        values={{ floor: plan.floor, alerts: plan.alerts }}
      />
      <div>
        <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
          Save
        </Button>
      </div>
    </form>
  )
}

/** Tabbed editors for everything the plan stores. */
export function ManagePlan({
  plan,
  revision,
  linked,
  today,
  categories,
  initialTab,
  open = false,
}: {
  plan: Plan
  revision: number
  linked: Linked
  today: string
  categories: string[]
  initialTab: Tab | null
  /** Open and scroll into view (an ?edit= link); otherwise starts folded on initialTab. */
  open?: boolean
}) {
  const [tab, setTab] = useState<Tab>(initialTab ?? 'accounts')
  const { save, busy, error } = usePlanActions(revision)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [open])

  const current = TABS.find((t) => t.id === tab)!
  const count = (id: Tab) => (id === 'cushion' ? null : plan[id].length)
  return (
    <Card ref={ref} id="manage" aria-labelledby="manage-h" className="scroll-mt-4 p-6">
      <details className="disclosure" open={open || undefined}>
        <summary>
          <CardTitle id="manage-h" className="m-0">
            Edit your plan
          </CardTitle>
        </summary>
        <div className="flex flex-col gap-5 pt-4">
      <datalist id="plan-categories">
        {categories.map((c) => (
          <option key={c} value={c} label={categoryName(c)} />
        ))}
      </datalist>
      <div role="tablist" aria-label="Plan sections" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={'plan-tab-' + t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            aria-controls="plan-panel"
            onClick={() => setTab(t.id)}
            className={cn(
              'min-h-11 cursor-pointer rounded-lg border border-field bg-white px-3.5 text-sm font-medium text-ink hover:border-ink',
              'aria-selected:border-ink aria-selected:bg-ink aria-selected:text-white'
            )}
          >
            {t.label}
            {count(t.id) ? <span className="num ml-1.5 opacity-70">{count(t.id)}</span> : null}
          </button>
        ))}
      </div>
      <div id="plan-panel" role="tabpanel" aria-labelledby={'plan-tab-' + tab} className="border-t border-hairline pt-5">
        {tab === 'cushion' ? (
          <CushionForm key={revision} plan={plan} save={save} busy={busy} />
        ) : (
          <Editor key={tab} group={tab} plan={plan} linked={linked} today={today} save={save} busy={busy} empty={current.empty} />
        )}
        {error && (
          <p role="alert" className="mt-3 mb-0 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
        </div>
      </details>
    </Card>
  )
}
