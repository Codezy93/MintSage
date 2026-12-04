import 'server-only'

export async function service(path: '/vault' | '/generate' | '/models' | '/models/pull' | '/models/pulls', input?: object) {
  const owner = process.env.MINTSAGE_OWNER, secret = process.env.AGENT_SERVICE_SECRET
  if (!owner || !secret) throw new Error('Start the local service')
  // Local models on a CPU can take minutes to answer a long prompt.
  const result = await fetch(agentOrigin() + path, {
    method: input === undefined ? 'GET' : 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(180000),
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret, 'X-MintSage-User': owner},
    body: input === undefined ? undefined : JSON.stringify(input),
  })
  if (!result.ok) throw new Error('Local service unavailable')
  return result.json()
}
export async function generate(prompt: string, structured = false): Promise<string> {
  return (await service('/generate', {prompt, structured})).text
}
export async function bankToken(ref: string): Promise<string | null> {
  if (!ref.startsWith('bank/')) return null
  return (await service('/vault', {action: 'read', ref})).value
}

export function agentOrigin() {
  return process.env.MINTSAGE_COMPOSE === '1' ? 'http://agent:8001' : 'http://127.0.0.1:8001'
}
/** A reply Ollama must shape to `schema` while decoding (cloud providers get JSON mode). */
export async function generateJson(prompt: string, schema: object): Promise<string> {
  return (await service('/generate', {prompt, structured: true, schema})).text
}
