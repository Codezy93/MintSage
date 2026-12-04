'use client'

import { useChartStable } from '@/components/charts/chart-context'

/** Dollar labels down the left edge of a bklit time-series chart. */
export function YAxisLabels({ ticks = 4, format }: { ticks?: number; format: (n: number) => string }) {
  const { yScale } = useChartStable()
  const values = yScale.ticks(ticks)
  return (
    <g aria-hidden="true">
      {values.map((v) => (
        <text
          key={v}
          x={-10}
          y={yScale(v)}
          dy="0.32em"
          textAnchor="end"
          className="num fill-slate"
          style={{ fontSize: 12 }}
        >
          {format(v)}
        </text>
      ))}
    </g>
  )
}
YAxisLabels.__isPostOverlay = true

/** Small label pinned to the right end of a horizontal value, e.g. "Cushion $500". */
export function LineLabel({ value, text, color }: { value: number; text: string; color: string }) {
  const { yScale, innerWidth } = useChartStable()
  const y = yScale(value)
  if (!Number.isFinite(y)) return null
  return (
    <text x={innerWidth - 4} y={y - 8} textAnchor="end" style={{ fontSize: 12, fontWeight: 500, fill: color, paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4 }}>
      {text}
    </text>
  )
}
LineLabel.__isPostOverlay = true

export const compactUsd = (n: number) => {
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`
  return `${sign}$${Math.round(abs)}`
}
