import { countsAsSpending, type TransactionRecord } from '@/types/transactions'
import { dayAdd } from '@/lib/planning/calendar'
import { calculate } from '@/lib/planning/engine'
import { detectSubscriptions } from '@/lib/planning/subscriptions'
import { scenarioSchema, type Context, type Plan } from '@/lib/planning/types'
import { categoryName, longDate, shortDate, usd, usdCents } from '@/lib/ui/format'
import { checkAnswer, SYSTEM_RULES } from './guardrails'

/**
 * The Ask agent. It plans which read-only tools to call (the model picks; rules take over
 * when the model's pick is unusable), runs them on the person's own data, then writes an
 * answer whose every figure must come from a tool result. It never changes anything: when a
 * change would help it offers an action the person can press.
 */

export const TOOLS = {
  spending: 'Total spent at a merchant or on a category over the last N days. Args: target (merchant or category), days.',
  top_categories: 'Where money went: spending by category over the last N days. Args: days.',
  subscriptions: 'Repeating charges found in the bank data and in the plan, with monthly cost.',
  cash_outlook: 'Checking balance today, safety buffer, lowest projected balance, payday and safe-to-spend.',
  afford: 'Only when the person plans to buy or pay for something: simulate that one-off purchase and show the effect on cash. Args: amount.',
  compare_months: 'This month versus last month (full months early in a month), and the category that changed most.',
} as const
export type ToolName = keyof typeof TOOLS

export interface Call {
  tool: ToolName
  target?: string
  days?: number
  amount?: number
  /** For afford: the purchase date, read from the question (tomorrow if it names none). */
  date?: string
}
export interface Step extends Call {
  /** Who chose this step: the model, or the rules when the model's choice was unusable. */
  by: 'model' | 'rules'
  label: string
  summary: string
  facts: string[]
  figures: number[]
  /** Counts the tool returned (charges, subscriptions…), checked separately from money. */
  counts?: number[]
  /** For yes/no questions: what the numbers say, so the answer can't claim the opposite. */
  verdict?: 'yes' | 'no'
}
export type Action = { kind: 'rescue'; label: string } | { kind: 'link'; label: string; href: string }
export type AgentEvent =
  | { type: 'plan'; by: 'model' | 'rules' }
  | { type: 'step'; step: Omit<Step, 'facts' | 'figures'> }
  | { type: 'answer'; answer: string; note: string; actions: Action[]; checked: boolean }

export interface Data {
  plan: Plan
  ctx: Context
  today: string
}

const MAX_STEPS = 4
const spend = (rows: TransactionRecord[]) => rows.filter((t) => t.currency === 'USD' && countsAsSpending(t))
const since = (rows: TransactionRecord[], days: number, today: string) => rows.filter((t) => t.date > dayAdd(today, -days) && t.date <= today)
const clampDays = (d?: number) => Math.min(365, Math.max(1, Math.round(d || 30)))
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** When the question says the purchase happens: "next Friday", "this weekend", "in 10 days", "on Dec 18". */
export function whenFromQuestion(question: string, today: string): string {
  const q = question.toLowerCase()
  const weekday = new Date(today + 'T00:00:00Z').getUTCDay()
  const ahead = (target: number) => dayAdd(today, ((target - weekday + 7) % 7) || 7)
  const inDays = q.match(/\bin (\d{1,3}) days?\b/)
  if (inDays) return dayAdd(today, Math.max(1, Number(inDays[1])))
  const md = q.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/)
  if (md) {
    const month = MONTHS.indexOf(md[1]) + 1
    let date = `${today.slice(0, 4)}-${String(month).padStart(2, '0')}-${md[2].padStart(2, '0')}`
    if (date <= today) date = `${Number(today.slice(0, 4)) + 1}${date.slice(4)}`
    if (!Number.isNaN(Date.parse(date))) return date
  }
  const day = WEEKDAYS.findIndex((d) => q.includes(d))
  if (day >= 0) {
    // "next Friday" on a Thursday means the Friday of next week, not tomorrow.
    const date = ahead(day)
    const nextMonday = ahead(1)
    return new RegExp(`\\bnext ${WEEKDAYS[day]}`).test(q) && date < nextMonday ? dayAdd(date, 7) : date
  }
  if (/\bweekend\b/.test(q)) return ahead(6)
  if (/\bnext week\b/.test(q)) return dayAdd(today, 7)
  if (/\bnext month\b/.test(q)) return dayAdd(today.slice(0, 8) + '01', 32).slice(0, 8) + '01'
  return dayAdd(today, 1)
}
const when = (date: string, today: string) => (date === dayAdd(today, 1) ? 'tomorrow' : 'on ' + longDate(date))

export function runTool(call: Call, data: Data): Omit<Step, 'by'> {
  const { ctx, plan, today } = data
  const rows = spend(ctx.transactions)
  switch (call.tool) {
    case 'spending': {
      const days = clampDays(call.days)
      const target = (call.target ?? '').toLowerCase().trim()
      const recent = since(rows, days, today)
      const merchant = target ? recent.filter((t) => t.vendor.toLowerCase().includes(target)) : []
      const category = merchant.length || !target ? [] : recent.filter((t) => categoryName(t.category).toLowerCase().includes(target) || t.category.toLowerCase().replaceAll('_', ' ').includes(target))
      const hits = target ? (merchant.length ? merchant : category) : recent
      const name = !target ? 'everything' : merchant.length ? merchant[0].vendor : category.length ? categoryName(category[0].category) : call.target!
      const total = hits.reduce((s, t) => s + t.amount, 0)
      const fact = hits.length
        ? `You spent ${usdCents(total)} ${target ? (merchant.length ? 'at ' : 'on ') + name : 'in total'} in the last ${days} days, across ${hits.length} ${hits.length === 1 ? 'charge' : 'charges'}.`
        : `No spending ${target ? 'matching ' + name : ''} in the last ${days} days.`
      return { ...call, days, counts: [hits.length], label: `Looked up spending${target ? ' on ' + name : ''}, last ${days} days`, summary: hits.length ? `${usdCents(total)} · ${hits.length} charges` : 'Nothing found', facts: [fact], figures: [total, hits.length, days] }
    }
    case 'top_categories': {
      const days = clampDays(call.days)
      const totals = new Map<string, number>()
      for (const t of since(rows, days, today)) totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount)
      const top = [...totals].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 4)
      const all = [...totals.values()].reduce((a, b) => a + b, 0)
      const fact = top.length ? `In the last ${days} days your biggest categories were ${top.map(([c, v]) => `${categoryName(c)} (${usd(v)})`).join(', ')}, out of ${usd(all)} in total.` : `No spending in the last ${days} days.`
      return { ...call, days, counts: [top.length], label: `Grouped spending by category, last ${days} days`, summary: top.length ? `Top: ${categoryName(top[0][0])} ${usd(top[0][1])}` : 'Nothing found', facts: [fact], figures: [all, days, ...top.map(([, v]) => v)] }
    }
    case 'subscriptions': {
      const found = detectSubscriptions(ctx.transactions, today)
      const planned = plan.schedules.filter((s) => s.kind === 'subscription')
      const monthly = found.reduce((s, d) => s + d.monthly, 0)
      const names = found.slice(0, 4).map((d) => `${d.name} (${usdCents(d.amount)} ${d.frequency})`)
      const facts = [
        found.length ? `MintSage found ${found.length} repeating ${found.length === 1 ? 'charge' : 'charges'} costing about ${usd(monthly)} a month: ${names.join(', ')}.` : 'No steady repeating charges found in your bank data.',
        ...(planned.length ? [`Separately, your plan already tracks ${planned.map((p) => p.name).join(', ')}.`] : []),
      ]
      return { ...call, counts: [found.length], label: 'Scanned bank data for repeating charges', summary: `${found.length} found · ${usd(monthly)}/mo`, facts, figures: [found.length, monthly, planned.length, ...found.map((d) => d.amount), ...found.map((d) => d.monthly)] }
    }
    case 'cash_outlook': {
      const r = calculate(plan, ctx)
      if (r.opening === null) return { ...call, label: 'Checked your cash outlook', summary: 'No balance yet', facts: ['There is no checking balance yet, so MintSage cannot project cash.'], figures: [] }
      const short = r.opening < r.floor
      const facts = [
        `Checking is ${usd(r.opening)} today against a ${usd(r.floor)} safety buffer${short ? `, ${usd(r.floor - r.opening)} short` : ''}.`,
        r.lowest !== null ? `The lowest projected balance in the next 60 days is ${usd(r.lowest)}.` : '',
        r.payday && r.allowance !== null ? `Safe to spend until payday on ${shortDate(r.payday)}: ${usd(r.allowance)}.` : '',
      ].filter(Boolean)
      return { ...call, label: 'Checked balance, safety buffer and the next 60 days', summary: short ? `${usd(r.floor - r.opening)} below buffer` : `Lowest ${usd(r.lowest)}`, facts, figures: [r.opening, r.floor, r.floor - r.opening, r.lowest ?? 0, r.allowance ?? 0] }
    }
    case 'afford': {
      const amount = Math.max(0, Math.round((call.amount ?? 0) * 100) / 100)
      if (!amount) return { ...call, label: 'Tried a what-if purchase', summary: 'Needs an amount', facts: ['Say an amount, for example “Can I afford $300?”.'], figures: [] }
      const base = calculate(plan, ctx)
      const date = call.date && call.date > today ? call.date : dayAdd(today, 1)
      const next = calculate(plan, ctx, scenarioSchema.parse({ purchase: amount, date }))
      const low = next.lowestAhead ?? next.lowest
      const ok = low !== null && low >= next.floor
      const facts = [
        `A ${usdCents(amount)} purchase ${when(date, today)} would leave the lowest projected balance at ${usd(low)}, ${ok ? 'still above' : 'below'} your ${usd(next.floor)} safety buffer.`,
        ...(base.payday && next.beforePayday !== null && base.beforePayday !== null ? [`Before payday on ${shortDate(base.payday)} cash would be ${usd(next.beforePayday)} instead of ${usd(base.beforePayday)}.`] : []),
      ]
      return { ...call, amount, date, verdict: ok ? 'yes' : 'no', label: `Simulated a ${usdCents(amount)} purchase ${when(date, today)}`, summary: ok ? 'Stays above buffer' : 'Dips below buffer', facts, figures: [amount, low ?? 0, next.floor, next.beforePayday ?? 0, base.beforePayday ?? 0] }
    }
    case 'compare_months': {
      const day = Number(today.slice(8, 10))
      const first = today.slice(0, 8) + '01'
      const prevFirst = dayAdd(first, -1).slice(0, 8) + '01'
      // Early in a month there is too little to compare, so compare the last two full months.
      const full = day < 10
      const [aFrom, aTo, bFrom, bTo] = full
        ? [prevFirst, dayAdd(first, -1), dayAdd(prevFirst, -1).slice(0, 8) + '01', dayAdd(prevFirst, -1)]
        : [first, today, prevFirst, dayAdd(prevFirst, day - 1)]
      const by = (from: string, to: string) => {
        const m = new Map<string, number>()
        for (const t of rows) if (t.date >= from && t.date <= to) m.set(t.category, (m.get(t.category) ?? 0) + t.amount)
        return m
      }
      const a = by(aFrom, aTo)
      const b = by(bFrom, bTo)
      const sum = (m: Map<string, number>) => [...m.values()].reduce((x, y) => x + y, 0)
      const now = sum(a)
      const before = sum(b)
      const diff = now - before
      const moves = [...new Set([...a.keys(), ...b.keys()])].map((c) => [c, (a.get(c) ?? 0) - (b.get(c) ?? 0)] as const).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))
      const [cat, change] = moves[0] ?? ['', 0]
      const month = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
      const facts = [
        full
          ? `This month has only ${day} ${day === 1 ? 'day' : 'days'} of data, so comparing full months: you spent ${usd(now)} in ${month(aFrom)} versus ${usd(before)} in ${month(bFrom)} (${usd(Math.abs(diff))} ${diff >= 0 ? 'more' : 'less'}).`
          : `This month so far you spent ${usd(now)}, versus ${usd(before)} over the same ${day} days last month (${usd(Math.abs(diff))} ${diff >= 0 ? 'more' : 'less'}).`,
        ...(cat && Math.round(change) !== 0 ? [`The biggest change was ${categoryName(cat)}: ${usd(Math.abs(change))} ${change >= 0 ? 'more' : 'less'}.`] : []),
      ]
      return { ...call, label: full ? `Compared ${month(aFrom)} with ${month(bFrom)}` : 'Compared this month with last month', summary: `${usd(now)} vs ${usd(before)}`, facts, figures: [now, before, Math.abs(diff), day, Math.abs(change)] }
    }
  }
}

/** The steps a careful person would take for this question; used when the model can't plan. */
export function rulePlan(question: string, merchants: string[]): Call[] {
  const q = question.toLowerCase()
  const calls: Call[] = []
  const amount = q.match(/\$\s*(\d[\d,]*(?:\.\d{1,2})?)/)
  const days = Number(q.match(/(\d+)\s*days?/)?.[1]) || (/\bthis month\b/.test(q) ? 30 : /\bweek\b/.test(q) ? 7 : /\byear\b/.test(q) ? 365 : 30)
  if (amount && BUYING.test(q)) calls.push({ tool: 'afford', amount: Number(amount[1].replaceAll(',', '')) })
  if (/subscri|recurring|repeat/.test(q)) calls.push({ tool: 'subscriptions' })
  if (/safe|left|balance|buffer|payday|short|enough|rent|cash|afford|fix/.test(q) && !calls.some((c) => c.tool === 'cash_outlook')) calls.push({ tool: 'cash_outlook' })
  if (/compare|than last|vs\.?|versus|more this month|less this month/.test(q)) calls.push({ tool: 'compare_months' })
  const merchant = merchants.find((m) => m.length > 2 && q.includes(m.toLowerCase()))
  const target = merchant ?? q.match(/\b(?:at|on|for)\s+([a-z][a-z &'-]{2,30}?)(?:\s+(?:in|over|this|last|during)\b|\?|$)/)?.[1]?.trim()
  if (/how much|spent|spend|cost/.test(q) && !amount) calls.push({ tool: 'spending', target, days })
  if (/where|categor|most|biggest|go\b/.test(q)) calls.push({ tool: 'top_categories', days })
  if (!calls.length) calls.push({ tool: 'cash_outlook' }, { tool: 'top_categories', days })
  return calls.slice(0, MAX_STEPS)
}

const PICK = {
  type: 'object',
  properties: {
    tool: { type: 'string', enum: [...Object.keys(TOOLS), 'answer'] },
    target: { type: 'string' },
    days: { type: 'integer' },
    amount: { type: 'number' },
  },
  required: ['tool'],
}

function pickPrompt(question: string, steps: Step[]) {
  return [
    'You are the planning step of a personal finance assistant. Pick ONE tool to call next, or "answer" when the results below are enough.',
    'Tools:',
    ...Object.entries(TOOLS).map(([k, v]) => `- ${k}: ${v}`),
    steps.length ? 'Results so far:\n' + steps.map((s) => `- ${s.tool}: ${s.facts.join(' ')}`).join('\n') : 'No results yet.',
    `Question: ${question}`,
    'Reply with JSON: {"tool": one tool name or "answer", plus only the arguments that tool needs}. Use a target only if the question names it.',
  ].join('\n')
}

const BUYING = /afford|\bbuy|purchase|pay for|spend|\bget\b|trip|book|order/i

function valid(raw: string, question: string): Call | 'answer' | null {
  try {
    const v = JSON.parse(raw) as Omit<Partial<Call>, 'tool'> & { tool?: string }
    if (v.tool === 'answer') return 'answer'
    if (!v.tool || !(v.tool in TOOLS)) return null
    if (v.tool === 'afford' && !(Number(v.amount) > 0)) return null
    // A purchase simulation only makes sense when the person is buying something.
    if (v.tool === 'afford' && !BUYING.test(question)) return null
    // Small models copy names from examples; a target the question never mentions is invented.
    if (typeof v.target === 'string' && v.target.trim() && !question.toLowerCase().includes(v.target.trim().toLowerCase())) delete v.target
    // A tiny window ("last 3 days") for a question about months finds nothing; use the default.
    const days = Number.isFinite(v.days) && !(Number(v.days) < 7 && !/\b(day|days|week|today|yesterday)\b/i.test(question)) ? v.days : undefined
    return { tool: v.tool as ToolName, target: typeof v.target === 'string' ? v.target.slice(0, 40) : undefined, days, amount: Number.isFinite(v.amount) ? v.amount : undefined }
  } catch {
    return null
  }
}

function stance(answer: string) {
  const yes = /^\s*(yes\b|you can afford|you('| ca)n afford it)/i.test(answer) || (/\byou can afford\b|\bstays? above\b/i.test(answer) && !/\b(not|n't|cannot)\b[^.]*afford/i.test(answer))
  const no = /^\s*no\b|\b(can(no|')t|not) afford\b|\bwould (dip|fall|go|drop) below\b|\bnot without\b/i.test(answer)
  return { yes, no }
}

/** An answer that says yes when the simulation says no (or the reverse) is rejected. */
export function contradicts(answer: string, verdict: Step['verdict']) {
  if (!verdict) return false
  const { yes, no } = stance(answer)
  return verdict === 'no' ? yes && !no : no && !yes
}

/**
 * An answer with no figures passes the figure checks, so a refusal ("I cannot provide financial
 * advice") or a reply that never says yes or no to a simulated purchase is rejected too.
 */
export function evades(answer: string, verdict: Step['verdict']): string | null {
  if (/\b(can(no|')t|unable to|not able to|won't)\s+(provide|give|offer|help)\b|\bfinancial advice\b/i.test(answer)) return 'refuses although the tools answered it'
  if (verdict) {
    const { yes, no } = stance(answer)
    if (!yes && !no) return `does not say whether it fits (the simulation says ${verdict})`
  }
  return null
}

const WORDS: Record<string, number> = { no: 0, zero: 0, one: 1, a: 1, an: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
/** Counts like "one subscription" must match a count a tool returned. */
export function wrongCounts(answer: string, figures: number[]) {
  const out: string[] = []
  for (const m of answer.matchAll(/\b(no|zero|one|a|an|single|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:repeating\s+|recurring\s+)?(subscriptions?|charges?|categories|category|plans?)\b/gi)) {
    const n = WORDS[m[1].toLowerCase()] ?? Number(m[1])
    if (!figures.includes(n)) out.push(`says ${m[0]}`)
  }
  return out
}

/**
 * A real figure under the wrong label still passes the figure check ("$1,696 on Uber" when
 * $1,696 is all spending). Two labels the model tends to swap are checked against the tools.
 */
export function wrongLabels(answer: string, steps: Pick<Step, 'tool' | 'facts' | 'figures'>[]) {
  const out: string[] = []
  const money = (s: string) => Number(s.replaceAll(',', ''))
  const near = (a: number, b: number) => Math.abs(a - b) < 1
  for (const m of answer.matchAll(/\$(\d[\d,]*(?:\.\d{1,2})?)\s+(?:on|at)\s+([A-Z][\w&'-]*(?:\s+[A-Z][\w&'-]*)*)/g)) {
    const name = m[2].toLowerCase()
    const about = steps.filter((s) => s.tool === 'spending' && s.facts.some((f) => f.toLowerCase().includes(name)))
    if (about.length && !about.some((s) => s.figures.some((f) => near(f, money(m[1]))))) out.push(`says ${m[0]}, but the lookup for ${m[2]} found a different amount`)
    if (!about.length && steps.some((s) => s.tool === 'spending' && s.facts.some((f) => /no spending/i.test(f)))) out.push(`says ${m[0]}, but the lookup found no spending there`)
  }
  const sim = steps.find((s) => s.tool === 'afford')
  if (sim) {
    // "your balance would be $X", "would leave you with $X", or the model's own "… = $X" sum.
    const claims = /\b(?:balance|cash|you)\b[^.$]{0,25}\b(?:will|would)\b[^.$]{0,20}\$(\d[\d,]*(?:\.\d{1,2})?)|\b(?:will|would)\s+(?:leave|put|bring|drop)\b[^.$]{0,40}\$(\d[\d,]*(?:\.\d{1,2})?)|=\s*-?\$(\d[\d,]*(?:\.\d{1,2})?)/gi
    const [, low, , beforePayday] = sim.figures
    for (const m of answer.matchAll(claims)) {
      const said = m[1] ?? m[2] ?? m[3]
      if (![low, beforePayday].some((f) => near(f, money(said)))) out.push(`says the balance after the purchase is $${said}, but the simulation says $${Math.round(low)}`)
    }
  }
  return out
}

const sameCall = (a: Call, b: Call) => a.tool === b.tool && (a.target ?? '') === (b.target ?? '') && (a.amount ?? 0) === (b.amount ?? 0)

export async function* runAgent(
  question: string,
  data: Data,
  model: { pick: (prompt: string, schema: object) => Promise<string>; write: (prompt: string) => Promise<string> }
): AsyncGenerator<AgentEvent> {
  const merchants = [...new Set(data.ctx.transactions.map((t) => t.vendor))]
  const fallback = rulePlan(question, merchants)
  const steps: Step[] = []
  let modelPlanning = true
  for (let i = 0; i < MAX_STEPS; i++) {
    let call: Call | null = null
    let by: Step['by'] = 'model'
    if (modelPlanning) {
      const choice = await model.pick(pickPrompt(question, steps), PICK).then((raw) => valid(raw, question)).catch(() => null)
      if (choice === 'answer' && steps.length) break
      if (choice && choice !== 'answer' && !steps.some((s) => sameCall(s, choice))) call = choice
      else modelPlanning = false // one unusable pick and the rules finish the plan
    }
    if (!call) {
      call = fallback.find((c) => !steps.some((s) => sameCall(s, c))) ?? null
      by = 'rules'
      // The rules plan is complete once its own steps have run.
      if (!call) break
    }
    if (call.tool === 'afford') call = { ...call, date: whenFromQuestion(question, data.today) }
    if (i === 0) yield { type: 'plan', by }
    const step: Step = { ...runTool(call, data), by }
    steps.push(step)
    yield { type: 'step', step: { tool: step.tool, target: step.target, days: step.days, amount: step.amount, date: step.date, by, label: step.label, summary: step.summary } }
  }

  const facts = steps.flatMap((s) => s.facts)
  const figures = steps.flatMap((s) => s.figures)
  const actions: Action[] = []
  const r = calculate(data.plan, data.ctx)
  const aboutCash = steps.some((s) => s.tool === 'cash_outlook' || s.tool === 'afford')
  if (aboutCash && r.opening !== null && (r.opening < r.floor || r.crossing)) actions.push({ kind: 'rescue', label: 'Help me fix this' })
  if (steps.some((s) => s.tool === 'subscriptions')) actions.push({ kind: 'link', label: 'Review subscriptions', href: '/planning?view=bills' })

  const prompt = [
    SYSTEM_RULES,
    'Answer the question in two or three short sentences, using only these results. Every dollar figure must appear in the results, with the same meaning it has there: a total for all spending is not spending at one merchant, and today’s balance is not the balance after a purchase.',
    'Results:',
    ...facts.map((f) => '- ' + f),
    `Question: ${question}`,
  ].join('\n')
  const verdict = steps.find((s) => s.verdict)?.verdict
  const lead = verdict === 'no' ? 'Not without dipping below your safety buffer. ' : verdict === 'yes' ? 'Yes, and you stay above your safety buffer. ' : ''
  let answer = ''
  let checked = false
  try {
    answer = (await model.write(prompt)).trim()
    const review = (a: string) => {
      const c = checkAnswer(a, figures, question)
      const extra = [...wrongCounts(a, steps.flatMap((s) => s.counts ?? [])), ...wrongLabels(a, steps), ...(contradicts(a, verdict) ? [`contradicts the simulation (the answer is ${verdict})`] : []), ...[evades(a, verdict)].filter((x): x is string => !!x)]
      return extra.length ? { ok: false, violations: [...c.violations, ...extra] } : c
    }
    let check = review(answer)
    if (!check.ok) {
      answer = (await model.write(prompt + `\nYour last answer was rejected (${check.violations.join('; ')}). Try again.`)).trim()
      check = review(answer)
    }
    checked = check.ok
  } catch {
    checked = false
  }
  if (!checked) answer = lead + facts.join(' ')
  yield { type: 'answer', answer, note: checked ? 'Every figure checked against the tool results.' : 'Written from the tool results directly.', actions, checked }
}
