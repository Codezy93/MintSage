import { z } from 'zod'
import { verifiedUser } from '@/lib/local/session'
import { service } from '@/lib/local/service'

/** Models installed in the bundled Ollama server. */
export async function GET() {
  if (!(await verifiedUser())) return new Response(null, { status: 401 })
  try {
    const [installed, downloads] = await Promise.all([service('/models'), service('/models/pulls').catch(() => ({ pulls: {} }))])
    return Response.json({ ...installed, pulls: downloads.pulls })
  } catch {
    return Response.json({ error: 'Ollama isn’t reachable. Check the ollama container.' }, { status: 503 })
  }
}

const pull = z.object({ model: z.string().regex(/^[\w.:/-]{1,150}$/) })

/** Starts downloading a model; poll GET until it appears. */
export async function POST(request: Request) {
  if (!(await verifiedUser())) return new Response(null, { status: 401 })
  const parsed = pull.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Enter a model name like llama3.2:3b' }, { status: 400 })
  try {
    return Response.json(await service('/models/pull', parsed.data), { status: 202 })
  } catch {
    return Response.json({ error: 'Couldn’t start the download.' }, { status: 503 })
  }
}
