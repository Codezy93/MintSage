'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/**
 * Formats a timestamp in the browser's time zone. The server renders a stable
 * UTC fallback so the HTML is complete before hydration.
 */
export function LocalTime({ iso, mode = 'relative' }: { iso: string; mode?: 'relative' | 'datetime' | 'time' }) {
  const text = useSyncExternalStore(
    subscribe,
    () => format(iso, mode, Intl.DateTimeFormat().resolvedOptions().timeZone),
    () => format(iso, mode, 'UTC')
  )
  return <time dateTime={iso}>{text}</time>
}

function format(iso: string, mode: 'relative' | 'datetime' | 'time', timeZone: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone })
  if (mode === 'time') return time
  const day = (d: Date) => d.toLocaleDateString('en-CA', { timeZone })
  const now = new Date()
  const yesterday = new Date(now.getTime() - 86400000)
  if (mode === 'relative') {
    if (day(date) === day(now)) return `today at ${time}`
    if (day(date) === day(yesterday)) return `yesterday at ${time}`
  }
  const sameYear = date.toLocaleDateString('en-US', { year: 'numeric', timeZone }) === now.toLocaleDateString('en-US', { year: 'numeric', timeZone })
  const dayText = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric', timeZone })
  return `${dayText} at ${time}`
}
