// Server-side only: reads the service secret. (No 'server-only' import so route tests can load it.)
import { forecastRequest, nextDay, projection } from '@/lib/transactions/contracts'
import type { z } from 'zod'

export type ForecastInput = z.infer<typeof forecastRequest>
export type ForecastResult =
  | { ok: true; output: z.infer<typeof projection>; input: ForecastInput }
  | { ok: false; status: number; error: string }

/** Calls the local forecast service as the verified owner. Never throws. */
export async function requestForecast(owner: string, raw: unknown): Promise<ForecastResult> {
  const parsed = forecastRequest.safeParse(raw)
  if (!parsed.success) return { ok: false, status: 400, error: 'Expected 60 consecutive days of USD spending' }
  const endpoint = URL.parse(process.env.FORECAST_URL || 'http://127.0.0.1:8000/forecast')
  if (!endpoint) return { ok: false, status: 503, error: 'Invalid forecast endpoint' }
  const secret = process.env.AGENT_SERVICE_SECRET
  const local =
    endpoint.protocol === 'http:' &&
    (['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
      (process.env.MINTSAGE_COMPOSE === '1' && endpoint.origin === 'http://forecast:8000'))
  if (!secret || !local) return { ok: false, status: 503, error: 'Forecast service configuration unavailable' }
  const signal = AbortSignal.timeout(8000)
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secret}`, 'X-MintSage-User': owner },
      body: JSON.stringify(parsed.data),
    })
    if (!res.ok) throw new Error('Service unavailable')
    const output = projection.parse(await res.json())
    if (!nextDay(parsed.data.user_dates[59], output.horizon_dates[0])) throw new Error('Misaligned horizon')
    return { ok: true, output, input: parsed.data }
  } catch {
    return signal.aborted
      ? { ok: false, status: 504, error: 'Forecast timed out' }
      : { ok: false, status: 502, error: 'Forecast service unavailable' }
  }
}
