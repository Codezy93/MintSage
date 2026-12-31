'use client'

export type Result = { ok: true } | { ok: false; error: string }

/** POST to an account settings endpoint and normalise the outcome. */
export async function post(path: 'settings' | 'sync', body: object = {}): Promise<Result> {
  try {
    const response = await fetch('/api/account/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.ok) return { ok: true }
    const payload = (await response.json().catch(() => null)) as { error?: string } | null
    return { ok: false, error: payload?.error || "That didn't work. Try again." }
  } catch {
    return { ok: false, error: "Can't reach MintSage. Check that it's still running." }
  }
}
