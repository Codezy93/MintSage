import type { Report } from '@/lib/planning/engine'
import { shortDate, usd } from '@/lib/ui/format'

/** Day-by-day projection table. Works in server and client components. */
export function CashCalendar({ calendar, floor }: { calendar: Report['calendar']; floor: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs font-semibold text-slate">
            {['Date', 'Planned', 'Money in', 'Money out', 'Set aside', 'Balance', 'Likely range'].map((h, i) => (
              <th key={h} scope="col" className={'border-b border-hairline px-2 py-2.5' + (i > 1 ? ' text-right' : '')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {calendar.map((d) => {
            const under = d.balance !== null && d.balance < floor
            return (
              <tr key={d.date} className={under ? 'bg-danger-soft' : undefined}>
                <td className="num lbl border-b border-hairline px-2 py-2 whitespace-nowrap">{shortDate(d.date)}</td>
                <td className="border-b border-hairline px-2 py-2">{d.items.join(', ')}</td>
                <td className="num border-b border-hairline px-2 py-2 text-right">{d.income ? usd(d.income) : ''}</td>
                <td className="num border-b border-hairline px-2 py-2 text-right">{d.outflow ? usd(d.outflow) : ''}</td>
                <td className="num border-b border-hairline px-2 py-2 text-right">{d.reserve ? usd(d.reserve) : ''}</td>
                <td className={'num border-b border-hairline px-2 py-2 text-right font-medium' + (under ? ' text-danger' : '')}>{usd(d.balance)}</td>
                <td className="num lbl border-b border-hairline px-2 py-2 text-right whitespace-nowrap">
                  {d.low === null || d.high === null ? '—' : `${usd(d.low)} – ${usd(d.high)}`}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
