import { readCompletion } from './completion'
import { ollamaUrl } from './brain-router'
import { parseCall, fallbackMessages } from './chat-tools'
import os from 'node:os'

/** Provider AI locale/OpenAI-compatible. Le capability sono dichiarate dal server o marcate sconosciute. */
export type AIProvider = 'ollama' | 'openai-compatible'
export type AIModel = {
  id: string
  provider: AIProvider
  baseUrl: string
  latencyMs?: number
  contextLength?: number
  tools?: boolean
  vision?: boolean
  embedding?: boolean
  parameters?: number
  sizeBytes?: number
  quantization?: string
}
export type AIMessage = { role: string; content: string; [key: string]: any }
export type AIConfig = {
  model?: string
  timeoutMs?: number
  maxContext?: number
  fallbackModels?: string[]
}

const local = (url: string) => /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?\/?$/i.test(url)
const safeUrl = (value: string, ollama = false) => {
  if (ollama) return ollamaUrl(value)
  const u = new URL(value)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw Error('Protocollo endpoint non consentito.')
  if (u.username || u.password || u.search || u.hash) throw Error('Endpoint non valido.')
  if (u.protocol === 'http:' && !local(u.origin)) throw Error('HTTP consentito solo per endpoint locali.')
  return u.origin
}
export async function discoverModels(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 1800,
  ollama = 'http://127.0.0.1:11434',
  onlyOllama = false,
  discoveryTimeoutMs = timeoutMs
): Promise<AIModel[]> {
  const found: AIModel[] = []
  const request = async (baseUrl: string, provider: AIProvider, path: string) => {
    try {
      const base = safeUrl(baseUrl, provider === 'ollama'),
        res = await fetchImpl(base + path, {
          signal: AbortSignal.timeout(provider === 'ollama' ? discoveryTimeoutMs : timeoutMs),
          redirect: 'error'
        })
      if (!res.ok) return
      const data: any = await res.json()
      const rows = provider === 'ollama' ? data.models : data.data
      if (!Array.isArray(rows)) return
      for (const row of rows) {
        const id = String((provider === 'ollama' ? row.name || row.model : row.id) || '').trim()
        if (!id || id.length > 200 || /[\r\n\0]/.test(id)) continue
        let contextLength = Number(
          row.context_length ||
            row.max_context_length ||
            row.meta?.['general.context_length'] ||
            row.details?.context_length
        )
        if (provider === 'ollama') {
          try {
            const detail = await fetchImpl(base + '/api/show', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ model: id }),
              signal: AbortSignal.timeout(timeoutMs),
              redirect: 'error'
            })
            if (detail.ok) {
              const info: any = await detail.json()
              row.capabilities = info.capabilities || row.capabilities
              row.details = info.details || row.details
              const explicit = Object.entries(info.model_info || {}).find(
                ([key, value]) => /context_length$/i.test(key) && Number(value) > 0
              )?.[1]
              const parameter = String(info.modelfile || '').match(/^PARAMETER\s+num_ctx\s+(\d+)/im)?.[1]
              contextLength = Number(explicit || parameter || contextLength)
            }
          } catch {
            /* limite non pubblicato: usare budget prudente */
          }
        }
        const parameters =
          Number(
            String(row.details?.parameter_size || row.params_string || '').match(/([\d.]+)\s*B/i)?.[1]
          ) || undefined
        found.push({
          id,
          provider,
          baseUrl: base,
          parameters,
          sizeBytes: Number(row.size || row.size_bytes) || undefined,
          quantization: row.details?.quantization_level || row.quantization,
          ...(Number.isFinite(contextLength) && contextLength > 0
            ? { contextLength: Math.min(contextLength, 2_000_000) }
            : {}),
          ...(row.capabilities?.includes?.('embedding') || row.type === 'embeddings'
            ? { embedding: true }
            : {}),
          ...(row.capabilities?.includes?.('tools') ? { tools: true } : {}),
          ...(row.capabilities?.includes?.('vision') || row.type === 'vlm' ? { vision: true } : {})
        })
      }
    } catch {
      /* servizio spento/non installato: rilevamento resta disponibile */
    }
  }
  await Promise.all([
    request(ollama, 'ollama', '/api/tags'),
    !onlyOllama && request('http://127.0.0.1:1234', 'openai-compatible', '/v1/models'),
    !onlyOllama && request('http://127.0.0.1:1234', 'openai-compatible', '/api/v0/models')
  ])
  const unique = new Map<string, AIModel>()
  for (const entry of found) {
    const key = entry.provider + ':' + entry.id
    unique.set(key, {
      ...unique.get(key), ...entry,
      parameters: entry.parameters || unique.get(key)?.parameters,
      sizeBytes: entry.sizeBytes || unique.get(key)?.sizeBytes,
      quantization: entry.quantization || unique.get(key)?.quantization
    })
  }
  return [...unique.values()].sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id))
}

export type ModelTask = 'chat' | 'coding' | 'reasoning' | 'planning' | 'vision' | 'voice'
export const modelKey = (m: AIModel) => m.provider + ':' + m.id
export const isVisionModel = (m: AIModel) =>
  !!m.vision ||
  (/(?:^|[-_/:])vl(?:[-_/:]|$)|vision|llava|minicpm[-_]?v|gemma[-_]?3(?!n)/i.test(m.id) &&
    !/gemma[-_]?3[:_-]1b/i.test(m.id))
export function classifyTask(text: string, images = false, voice = false): ModelTask {
  if (images) return 'vision'
  if (
    /```|\b(debug|bug|codice|coding|programma(?:re|zione)?|typescript|javascript|python|refactor|compila|implementa|funzione|stacktrace|sql)\b/i.test(
      text
    )
  )
    return 'coding'
  if (/\b(pianifica|piano|organizza|roadmap|strategia|scomponi|progetta)\b/i.test(text)) return 'planning'
  if (/\b(ragiona|dimostra|confronta|analizza|deduci|risolvi|valuta)\b/i.test(text)) return 'reasoning'
  return voice ? 'voice' : 'chat'
}
/** Explainable heuristic, not a benchmark. Reserve vision models for images; never use embeddings for chat. */
export function rankModels(
  inventory: AIModel[],
  task: ModelTask,
  options: { fixed?: string; vramGB?: number; pressure?: boolean } = {}
) {
  const capacity = Math.max(2, options.vramGB || 12) // RTX 5070 reference; telemetry overrides it.
  return inventory
    .filter((m) => !m.embedding && !/embed|rerank|bge-|e5-|:cloud|-cloud/i.test(m.id))
    .filter((m) => (task === 'vision' ? isVisionModel(m) : !isVisionModel(m)))
    .map((model) => {
      const size = model.parameters || Number(model.id.match(/(?:^|[-:_/])(\d+(?:\.\d+)?)b\b/i)?.[1]) || 0
      const weightGB = model.sizeBytes ? model.sizeBytes / 2 ** 30 : size ? size * 0.65 : 0
      const estimate = weightGB ? weightGB * 1.15 + 2 : 0
      let score = 30
      const reasons = [task === 'vision' ? 'capacità visiva' : 'modello testuale']
      const code = /coder|code|devstral|starcoder/i.test(model.id)
      const reasoning = /deepseek|qwq|qwen3|reason|\br1\b/i.test(model.id)
      if (model.tools && ['planning','coding','reasoning'].includes(task)) {
        score += 15
        reasons.push('strumenti nativi')
      }
      if (model.contextLength && ['planning','coding','reasoning'].includes(task))
        score += Math.min(12, model.contextLength / 2048)
      if (model.latencyMs && model.latencyMs > 0) score -= Math.min(15,model.latencyMs / 1000)
      if (task === 'coding' && code) {
        score += 55
        reasons.push('specializzato nel codice')
      }
      if (['reasoning', 'planning', 'coding'].includes(task) && reasoning) {
        score += 35
        reasons.push('famiglia orientata al ragionamento')
      }
      if (['chat', 'voice'].includes(task) && /qwen|llama|gemma|mistral/i.test(model.id)) {
        score += 22
        reasons.push('famiglia conversazionale')
      }
      if (['chat', 'voice'].includes(task) && code) score -= 15
      if (size) score += Math.min(size, 14)
      if (estimate > capacity) {
        score -= 65 + (estimate - capacity) * 4
        reasons.push('pesi stimati oltre il budget VRAM')
      } else if (estimate) {
        score += 20
        reasons.push('stima compatibile con ' + Number(capacity.toFixed(1)) + ' GB VRAM')
      } else reasons.push('dimensione non dichiarata')
      if (task === 'voice' || options.pressure) {
        score -= size * 3
        reasons.push('preferenza per latenza e memoria contenute')
      }
      if (options.fixed === modelKey(model)) {
        score += 10000
        reasons.unshift('bloccato dall’utente')
      }
      return {
        model,
        score: Math.round(score),
        reason: reasons.join('; '),
        estimatedGB: estimate || undefined
      }
    })
    .sort((a, b) => b.score - a.score || modelKey(a.model).localeCompare(modelKey(b.model)))
}
export function visionTaskConfig(options: {
  fixed?: string
  vramGB?: number
  pressure?: boolean
} = {}) {
  return { fixed: options.fixed || 'auto', vramGB: options.vramGB, pressure: options.pressure === true }
}

/** Seleziona il modello visivo locale per l’Agente Computer (Qwen3-VL quando disponibile). */
export function chooseComputerVisionModel(
  inventory: AIModel[],
  configured: Record<string, string> = {},
  options: { vramGB?: number; pressure?: boolean } = {}
) {
  return chooseModel(inventory, 'vision', {
    fixed: configured.vision && configured.vision !== 'auto' ? configured.vision : undefined,
    vramGB: options.vramGB,
    pressure: options.pressure
  })
}

export function chooseModel(
  inventory: AIModel[],
  task: ModelTask,
  options: Parameters<typeof rankModels>[2] = {}
) {
  const ranking = rankModels(inventory, task, options)
  if (options.fixed && !ranking.some((r) => modelKey(r.model) === options.fixed))
    throw Error(
      'Il modello bloccato non è disponibile o non è compatibile con ' +
        task +
        '. Seleziona Automatico in Motori e API.'
    )
  if (!ranking.length)
    throw Error(
      task === 'vision'
        ? 'Serve un modello visivo locale per questa immagine.'
        : 'Serve un modello testuale locale (ad esempio Qwen3 o Llama). I modelli Visione sono riservati alle immagini.'
    )
  return {
    ...ranking[0],
    task,
    mode: options.fixed ? 'fixed' : 'auto',
    ranking: ranking.map(({ model, score, reason }) => ({
      id: modelKey(model),
      score,
      reason
    }))
  }
}

export function contextBudget(
  model: AIModel,
  hardware: { ramGB?: number; freeRamGB?: number; vramGB?: number } = {},
  requested = 32768
) {
  const available = Math.max(1, Number(hardware.freeRamGB || hardware.ramGB || os.freemem() / 2 ** 30))
  // KV cache and runtime need working headroom; VRAM is optional and never presumed.
  const memoryCap = available >= 24 ? 65536 : available >= 12 ? 32768 : available >= 6 ? 16384 : 8192
  const declared = model.contextLength || 8192
  return Math.max(2048, Math.min(Math.floor(requested), declared, memoryCap, 131072))
}

export function compactHistory(messages: AIMessage[], budget: number, reserve = 2048) {
  let remaining = Math.max(0, (budget - reserve) * 3)
  const groups: AIMessage[][] = []
  const pinned:AIMessage[] = []
  for (const message of messages) {
    if (message.role === 'system') { pinned.push(message); continue }
    if (message.role === 'tool') {
      const group = groups.at(-1)
      if (group?.[0].tool_calls?.some(c => c.id === message.tool_call_id)) group.push(message)
    } else groups.push([message])
  }
  remaining -= JSON.stringify(pinned).length
  const kept: AIMessage[][] = []
  for (const group of groups.reverse()) {
    if (group[0].tool_calls?.length && !group[0].tool_calls.every(c => group.some(m => m.tool_call_id === c.id))) continue
    const cost = JSON.stringify(group).length
    if (cost > remaining) break
    kept.push(group)
    remaining -= cost
  }
  return [...pinned, ...kept.reverse().flat()]
}

/** Adattatore per modelli senza tool calling: accetta solo JSON conforme allo schema dichiarato. */
export function adaptToolResponse(text: string, definitions: any[]) {
  try {
    const tools = definitions.map((d) => ({ ...d.function, schema: d.function.parameters }))
    const call = parseCall(text, [], tools)
    if (call)
      return { id: 'adapted_' + call.name, type: 'function', function: { name: call.name, arguments: call.args } }
  } catch {
    return undefined
  }
}

/** Streaming cancellabile per Ollama e API OpenAI-compatible. Ritorna tool call grezze validate. */
export async function generate(
  model: AIModel,
  messages: AIMessage[],
  opts: {
    signal: AbortSignal
    timeoutMs?: number
    context?: number
    keepAlive?: string | number
    maxOutput?: number
    json?: boolean
    task?: ModelTask
    voice?: boolean
    tools?: any[]
    onToken?: (text: string) => void
    fetchImpl?: typeof fetch
  }
) {
  const base = safeUrl(model.baseUrl, model.provider === 'ollama'),
    fetchImpl = opts.fetchImpl || fetch
  const signal = AbortSignal.any([
    opts.signal,
    AbortSignal.timeout(Math.max(1000, Math.min(opts.timeoutMs || 150000, 600000)))
  ])
  const context = contextBudget(model, {}, opts.context)
  const isOllama = model.provider === 'ollama'
  const endpoint = isOllama ? base + '/api/chat' : base.replace(/\/$/, '') + '/v1/chat/completions'
  const maxTokens = opts.json
    ? Math.max(180, Math.min(opts.maxOutput || 180, Math.floor(context / 3)))
    : opts.voice
      ? 900
      : ['coding', 'planning', 'reasoning'].includes(opts.task || '')
        ? 4096
        : 1600
  const payload: any = isOllama
    ? {
        model: model.id,
        messages,
        stream: true,
        ...(/qwen3(?![-_]vl)/i.test(model.id)
          ? {
              think: !opts.voice && ['reasoning', 'planning'].includes(opts.task || '')
            }
          : {}),
        ...(opts.json ? { format: 'json' } : {}),
        keep_alive: opts.keepAlive ?? '30s',
        options: {
          num_ctx: context,
          num_predict: maxTokens,
          temperature: opts.json ? 0 : 0.35
        },
        ...(opts.tools?.length ? { tools: opts.tools } : {})
      }
    : {
        model: model.id,
        messages,
        stream: true,
        max_tokens: maxTokens,
        ...(opts.tools?.length ? { tools: opts.tools, tool_choice: 'auto' } : {})
      }
  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream, application/x-ndjson' },
      body: JSON.stringify(payload),
      redirect: 'error',
      cache: 'no-store'
    })
  } catch (error) {
    if (opts.signal.aborted) throw Error('Generazione annullata.')
    if (signal.aborted) throw Error('Tempo di generazione superato.')
    throw error
  }
  if (opts.tools?.length && [400, 404, 422].includes(response.status)) {
    await response.body?.cancel()
    return generate(model, fallbackMessages(messages, opts.tools), { ...opts, signal, tools: [] })
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw Error('Il modello non risponde (HTTP ' + response.status + ').')
  }
  return { ...await readCompletion(response, isOllama ? 'ollama' : 'openai', opts.signal, signal, opts.onToken), context }
}
