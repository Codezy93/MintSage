'use client'

import { useId, useMemo, useState } from 'react'
import type { TransactionRecord } from '@/types/transactions'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input, Select } from '@/components/ui/input'
import { categoryName, foreign, shortDate, signedCents } from '@/lib/ui/format'
import { categoryStyle } from '@/lib/ui/category-style'
import { cn } from '@/lib/utils'

const PER_PAGE = 8

type Sort = { key: 'date' | 'amount'; dir: 'asc' | 'desc' }

/** Last 14 days of activity. Plaid amounts are positive for money out. */
export function TransactionsCard({ transactions, category: initialCategory = 'All' }: { transactions: TransactionRecord[]; category?: string }) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState(initialCategory)
  const [sort, setSort] = useState<Sort>({ key: 'date', dir: 'desc' })
  const [page, setPage] = useState(0)

  const categories = useMemo(() => [...new Set(transactions.map((t) => t.category))].sort((a, b) => categoryName(a).localeCompare(categoryName(b))), [transactions])
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = transactions
      .map((t, i) => ({ t, i }))
      .filter(({ t }) => (!q || t.vendor.toLowerCase().includes(q)) && (category === 'All' || t.category === category))
    list.sort((a, b) => {
      const c = sort.key === 'date' ? a.t.date.localeCompare(b.t.date) || b.i - a.i : Math.abs(a.t.amount) - Math.abs(b.t.amount)
      return sort.dir === 'asc' ? c : -c
    })
    return list.map(({ t }) => t)
  }, [transactions, query, category, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE))
  const current = Math.min(page, pages - 1)
  const shown = rows.slice(current * PER_PAGE, current * PER_PAGE + PER_PAGE)
  const filtered = query.trim() !== '' || category !== 'All'
  const clear = () => {
    setQuery('')
    setCategory('All')
    setPage(0)
  }
  const sortBy = (key: Sort['key']) => {
    setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))
    setPage(0)
  }
  const aria = (key: Sort['key']) => (sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none')
  const arrow = (key: Sort['key']) => (sort.key === key ? (sort.dir === 'asc' ? ' ↑' : ' ↓') : '')

  return (
    <Card id="tx" aria-labelledby="tx-h" className="flex flex-[999_1_560px] scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="tx-h" className="type-h2 m-0">
          Last 14 days
        </h2>
        <span className="lbl num">
          {rows.length === transactions.length ? `${transactions.length} transactions` : `${rows.length} of ${transactions.length} transactions`}
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-1">
          <label htmlFor={id + 'q'} className="lbl">
            Search descriptions
          </label>
          <Input
            id={id + 'q'}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
            className="min-h-10"
          />
        </div>
        <div className="flex flex-[0_1_200px] flex-col gap-1">
          <label htmlFor={id + 'c'} className="lbl">
            Category
          </label>
          <Select
            id={id + 'c'}
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setPage(0)
            }}
            className="min-h-10"
          >
            <option value="All">All</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryName(c)}
              </option>
            ))}
          </Select>
        </div>
        {filtered && (
          <Button onClick={clear} size="sm" className="min-h-10">
            Clear filters
          </Button>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-left text-xs font-semibold text-slate">
              <th scope="col" aria-sort={aria('date')} className="w-[72px] border-b border-hairline px-2 py-2.5">
                <button type="button" onClick={() => sortBy('date')} className="min-h-8 cursor-pointer border-0 bg-transparent p-0 font-semibold text-inherit">
                  Date{arrow('date')}
                </button>
              </th>
              <th scope="col" className="border-b border-hairline px-2 py-2.5">
                Description
              </th>
              <th scope="col" className="border-b border-hairline px-2 py-2.5">
                Category
              </th>
              <th scope="col" aria-sort={aria('amount')} className="border-b border-hairline px-2 py-2.5 text-right">
                <button type="button" onClick={() => sortBy('amount')} className="min-h-8 cursor-pointer border-0 bg-transparent p-0 font-semibold text-inherit">
                  Amount{arrow('amount')}
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((t) => {
              const inflow = t.amount < 0
              return (
                <tr key={t.id} className="text-sm">
                  <td className="num lbl border-b border-hairline px-2 py-2.5 whitespace-nowrap">{shortDate(t.date)}</td>
                  <td className="max-w-[260px] truncate border-b border-hairline px-2 py-2.5" title={t.vendor}>
                    {t.vendor}
                    {t.pending && <span className="lbl"> · pending</span>}
                  </td>
                  <td className="border-b border-hairline px-2 py-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: categoryStyle(t.category).color + '1a', color: categoryStyle(t.category).color }}>
                      <span aria-hidden>{categoryStyle(t.category).emoji}</span>
                      {categoryName(t.category)}
                    </span>
                  </td>
                  <td className={cn('num border-b border-hairline px-2 py-2.5 text-right whitespace-nowrap', inflow ? 'font-semibold text-gain' : 'text-ink')}>
                    {t.currency === 'USD' ? signedCents(-t.amount) : (inflow ? '+' : '−') + foreign(t.amount, t.currency)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {rows.length === 0 && (
          <div className="px-2 py-7 text-center text-sm text-slate">
            {transactions.length ? 'No transactions in the last 14 days match these filters. ' : 'No transactions in the last 14 days.'}
            {filtered && (
              <button type="button" onClick={clear} className="min-h-8 cursor-pointer border-0 bg-transparent p-0 text-sm font-medium text-mint-deep underline">
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>
      {rows.length > PER_PAGE && (
        <div className="flex items-center justify-end gap-2 text-sm text-slate">
          <span className="num">
            {current * PER_PAGE + 1}–{Math.min(rows.length, current * PER_PAGE + PER_PAGE)} of {rows.length}
          </span>
          <Button size="sm" onClick={() => setPage(current - 1)} aria-disabled={current === 0} disabled={current === 0}>
            Previous
          </Button>
          <Button size="sm" onClick={() => setPage(current + 1)} aria-disabled={current >= pages - 1} disabled={current >= pages - 1}>
            Next
          </Button>
        </div>
      )}
    </Card>
  )
}
