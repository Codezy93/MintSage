'use client'

import { useMemo, useState } from 'react'
import { curveLinear } from 'd3-shape'
import { AreaChart } from '@/components/charts/area-chart'
import { Area } from '@/components/charts/area'
import { Grid } from '@/components/charts/grid'
import { XAxis } from '@/components/charts/x-axis'
import { ChartTooltip } from '@/components/charts/tooltip/chart-tooltip'
import { Segmented } from '@/components/ui/segmented'
import { longDate, shortDate, usd, usdCents } from '@/lib/ui/format'
import type { DailyPoint } from '@/lib/dashboard/summary'
import { YAxisLabels, compactUsd } from './chart-overlays'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

type Row = { date: Date; iso: string; amount: number; count: number | null; estimate: boolean }

export function DailySpendingChart({
  daily,
  forecast,
  foreignExcluded,
}: {
  daily: DailyPoint[]
  forecast: { date: string; amount: number }[] | null
  foreignExcluded: number
}) {
  const [range, setRange] = useState(60)
  const [showEstimate, setShowEstimate] = useState(true)
  const hasEstimate = !!forecast?.length
  const withEstimate = hasEstimate && showEstimate

  const rows = useMemo<Row[]>(() => {
    const actual = daily.slice(-range).map((d) => ({ date: new Date(d.date + 'T12:00:00Z'), iso: d.date, amount: Math.max(0, d.amount), count: d.count, estimate: false }))
    if (!withEstimate) return actual
    const ahead = forecast!.map((d) => ({ date: new Date(d.date + 'T12:00:00Z'), iso: d.date, amount: Math.max(0, d.amount), count: null, estimate: true }))
    return [...actual, ...ahead]
  }, [daily, forecast, range, withEstimate])

  const actual = rows.filter((r) => !r.estimate)
  const average = actual.reduce((s, r) => s + r.amount, 0) / Math.max(1, actual.length)
  const top = actual.reduce((a, r) => (r.amount > a.amount ? r : a), actual[0])
  const summary =
    `Daily spending, ${shortDate(actual[0].iso)} to ${shortDate(actual.at(-1)!.iso)}. Average ${usdCents(average)} a day. ` +
    `Highest ${usdCents(top.amount)} on ${shortDate(top.iso)}.` +
    (withEstimate ? ` Dashed line: estimate to ${shortDate(rows.at(-1)!.iso)}.` : '')

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="trend-h" className="type-h2 m-0">
            Daily spending
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate">
            <span className="flex min-h-9 items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-mint" />
              Actual
            </span>
            {hasEstimate && (
              <button
                type="button"
                aria-pressed={showEstimate}
                onClick={() => setShowEstimate((v) => !v)}
                className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-sm font-medium text-slate aria-pressed:bg-white aria-pressed:text-ink aria-pressed:shadow-[0_0_0_1px_var(--field)]"
              >
                <span className="h-0 w-3.5 border-t-2 border-dashed border-ink" />
                Estimate
              </button>
            )}
          </div>
        </div>
        <Segmented
          label="Days shown"
          value={range}
          onChange={setRange}
          options={[30, 60, 90].map((n) => ({ value: n, label: `${n} days` }))}
        />
      </div>
      <figure className="m-0 mt-2 [--chart-ratio:4/3] sm:[--chart-ratio:2/1] lg:[--chart-ratio:3/1]" aria-label={summary}>
        <AreaChart
          key={range + String(withEstimate)}
          data={rows}
          aspectRatio="var(--chart-ratio)"
          margin={{ top: 16, right: 12, bottom: 32, left: 52 }}
          animationDuration={700}
        >
          <Grid horizontal numTicksRows={4} strokeDasharray="0" fadeHorizontal={false} />
          <Area
            dataKey="amount"
            fill="var(--mint)"
            stroke="var(--mint)"
            fillOpacity={0.12}
            fadeBottom={100}
            curve={curveLinear}
            dashFromIndex={withEstimate ? actual.length - 1 : undefined}
            dashArray="5,4"
          />
          <YAxisLabels format={compactUsd} />
          <XAxis numTicks={5} />
          <ChartTooltip
            content={({ point }) => {
              const row = point as unknown as Row
              return (
                <div className="px-1 py-0.5 text-sm">
                  <div className="text-xs text-[#d5d8de]">{longDate(row.iso)}</div>
                  <div className="num mt-0.5 text-base font-medium text-lemon">{row.amount === 0 ? '$0' : usdCents(row.amount)}</div>
                  <div className="mt-0.5 text-xs text-[#d5d8de]">
                    {row.estimate
                      ? `Estimate · typical ${WEEKDAYS[row.date.getUTCDay()]}`
                      : row.count
                        ? `${row.count} ${row.count === 1 ? 'transaction' : 'transactions'}`
                        : 'No spending'}
                  </div>
                </div>
              )
            }}
          />
        </AreaChart>
        <figcaption className="sr-only">{summary}</figcaption>
      </figure>
      <p className="lbl mt-2.5 mb-0">
        Everyday spending, USD · avg {usd(average)}/day
        {foreignExcluded > 0 && ` · ${foreignExcluded} in other currencies left out`}
        {!hasEstimate && ' · estimate needs 60 days of history'}
      </p>
    </>
  )
}
