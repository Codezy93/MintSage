'use client'

import { curveStepAfter } from 'd3-shape'
import { AreaChart } from '@/components/charts/area-chart'
import { Area } from '@/components/charts/area'
import { Grid } from '@/components/charts/grid'
import { XAxis } from '@/components/charts/x-axis'
import { ChartTooltip } from '@/components/charts/tooltip/chart-tooltip'
import { longDate, shortDate, usd } from '@/lib/ui/format'
import { LineLabel, YAxisLabels, compactUsd } from './chart-overlays'

export interface BalanceDay {
  date: string
  balance: number
  items: string[]
  low: number | null
  high: number | null
}

type Row = { date: Date; iso: string; balance: number; cushion: number; items: string[]; low: number | null; high: number | null }

/** Projected checking balance with the cushion drawn as a dashed red line. */
export function BalanceChart({ days, floor, label }: { days: BalanceDay[]; floor: number; label: string }) {
  if (days.length < 2) return <p className="lbl py-8">Add a cash balance to draw the next 60 days.</p>
  const rows: Row[] = days.map((d) => ({ ...d, iso: d.date, date: new Date(d.date + 'T12:00:00Z'), cushion: floor }))
  const lowest = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0])
  const summary = `${label}. Lowest ${usd(lowest.balance)} on ${shortDate(lowest.iso)}. Safety buffer ${usd(floor)}.`
  return (
    <figure className="m-0 [--chart-ratio:4/3] sm:[--chart-ratio:2/1] lg:[--chart-ratio:3/1]" aria-label={summary}>
      <AreaChart data={rows} aspectRatio="var(--chart-ratio)" margin={{ top: 16, right: 12, bottom: 32, left: 52 }} animationDuration={700}>
        <Grid horizontal numTicksRows={4} strokeDasharray="0" fadeHorizontal={false} />
        <Area dataKey="balance" fill="var(--mint)" stroke="var(--mint)" strokeWidth={2.5} fillOpacity={0.1} fadeBottom={100} curve={curveStepAfter} />
        <Area dataKey="cushion" fill="var(--danger)" stroke="var(--danger)" strokeWidth={1.5} fillOpacity={0} showHighlight={false} dashFromIndex={0} dashArray="6,4" animate={false} />
        <YAxisLabels format={compactUsd} />
        <LineLabel value={floor} text={`Safety buffer ${usd(floor)}`} color="var(--danger)" />
        <XAxis numTicks={5} />
        <ChartTooltip
          showDots
          content={({ point }) => {
            const row = point as unknown as Row
            const under = row.balance < floor
            return (
              <div className="max-w-64 px-1 py-0.5 text-sm">
                <div className="text-xs text-paper">{longDate(row.iso)}</div>
                <div className="num mt-0.5 text-lg font-medium text-lemon">{usd(row.balance)}</div>
                {under && <div className="mt-0.5 text-xs text-[#f3b8ae]">{usd(floor - row.balance)} under your safety buffer</div>}
                {row.items.length > 0 && <div className="mt-0.5 text-xs whitespace-normal text-[#d5d8de]">{row.items.join(', ')}</div>}
                {row.low !== null && row.high !== null && (
                  <div className="mt-0.5 text-xs text-[#d5d8de]">
                    Likely {usd(row.low)} – {usd(row.high)}
                  </div>
                )}
              </div>
            )
          }}
        />
      </AreaChart>
      <figcaption className="sr-only">{summary}</figcaption>
    </figure>
  )
}
