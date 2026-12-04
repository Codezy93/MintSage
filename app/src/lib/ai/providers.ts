export type ProviderId = 'ollama' | 'gemini' | 'openai' | 'claude'

export interface ProviderInfo {
  id: ProviderId
  name: string
  where: string
  vendor: string
  needsKey: boolean
  keyHint: string
  modelHint: string
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'ollama', name: 'Ollama', where: 'On this computer · free', vendor: 'Ollama', needsKey: false, keyHint: '', modelHint: 'llama3.1:8b' },
  { id: 'gemini', name: 'Gemini', where: 'Online · Google API key', vendor: 'Google', needsKey: true, keyHint: 'AIza…', modelHint: 'gemini-model-name' },
  { id: 'openai', name: 'OpenAI', where: 'Online · OpenAI API key', vendor: 'OpenAI', needsKey: true, keyHint: 'sk-…', modelHint: 'gpt-model-name' },
  { id: 'claude', name: 'Claude', where: 'Online · Anthropic API key', vendor: 'Anthropic', needsKey: true, keyHint: 'sk-ant-…', modelHint: 'claude-sonnet-5-5' },
]

export function provider(id: string | null | undefined): ProviderInfo {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0]
}

/** `Ollama, on this computer` / `Claude, online` */
export function providerPlace(id: string | null | undefined) {
  const p = provider(id)
  return p.needsKey ? `${p.name}, online` : `${p.name}, on this computer`
}
