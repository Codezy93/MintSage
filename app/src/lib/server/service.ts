import 'server-only'

export async function service(path: '/vault' | '/generate', input?: object) {
  const owner = process.env.MINTSAGE_OWNER, secret = process.env.AGENT_SERVICE_SECRET
  if (!owner || !secret) throw new Error('Missing agent configuration')
  const result = await fetch(agentBaseUrl() + path, {
    method: input === undefined ? 'GET' : 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(180000),
    headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret, 'X-MintSage-User': owner},
    body: input === undefined ? undefined : JSON.stringify(input),
  })
  if (!result.ok) throw new Error('Agent service unavailable')
  return result.json()
}
export async function generate(prompt: string, structured = false): Promise<string> {
  return (await service('/generate', {prompt, structured})).text
}
export async function bankToken(ref: string): Promise<string | null> {
  if (!ref.startsWith('bank/')) return null
  return (await service('/vault', {action: 'read', ref})).value
}

export function agentBaseUrl() {
  const origin = process.env.MINTSAGE_ORIGIN
  if (!origin || !/^https:\/\/[a-z0-9.-]+$/.test(origin)) throw Error('Expected HTTPS application origin')
  return origin + '/backend'
}
export async function generateJson(prompt: string, schema: object): Promise<string> {
  return (await service('/generate', {prompt, structured: true, schema})).text
}
