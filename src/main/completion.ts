/** Stesso endpoint OpenAI-compatibile usato dai turni chat reali. */
export function chatCompletionsUrl(baseUrl: string) {
  const url = new URL(baseUrl)
  const base = baseUrl.replace(/\/+$/, '')
  if (/\/chat\/completions$/i.test(base)) return base
  const prefix = url.pathname === '/' && url.hostname !== 'models.inference.ai.azure.com' ? '/v1' : ''
  return base + prefix + '/chat/completions'
}

function parseArgs(value: any) {
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      throw Error('Il modello ha restituito parametri strumento non validi.')
    }
  }
  if (!value || Array.isArray(value) || typeof value !== 'object')
    throw Error('Parametri strumento non validi.')
  if (JSON.stringify(value).length > 16000) throw Error('Parametri strumento troppo grandi.')
  return value
}

// Non propagare mai il corpo di errore: può contenere prompt, URL o credenziali.
export function providerFailure(data: any, status = 0) {
  const err = data?.error ?? data
  const code = status || (/^[45]\d\d$/.test(String(err?.code)) ? Number(err.code) : 0)
  const reason = String(err?.code || '') + ' ' + String(err?.message || '')
  const missing =
    code === 404 ||
    /model[_ -]?(not[_ -]?found|decommissioned|unavailable)|invalid model|model.*(?:does not exist|not found|not available|retired|decommissioned)|no endpoints found/i.test(
      reason
    )
  const detail = missing
    ? 'modello non disponibile'
    : code === 429
      ? 'limite di richieste raggiunto'
      : code === 402
        ? 'credito o piano insufficiente'
        : code === 401
          ? 'chiave non valida'
          : code === 403
            ? 'accesso negato'
            : 'errore del provider'
  return Object.assign(Error((code ? 'HTTP ' + code + ' · ' : '') + detail), {
    status: code,
    missing,
    providerError: true
  })
}

export async function readCompletion(
  response: Response,
  provider: 'ollama' | 'openai' | 'gemini',
  parent: AbortSignal,
  signal: AbortSignal,
  onToken?: (chunk: string) => void
) {
  const isOllama = provider === 'ollama'
  const decoder = new TextDecoder()
  let pending = '',
    text = '',
    calls: any[] = []
  let model = '',
    bytes = 0,
    finished = false,
    metrics: Record<string, number> | undefined
  const emit = (value: any) => {
    if (typeof value !== 'string' || !value) return
    text += value
    onToken?.(value)
  }
  const accept = (line: string) => {
    if (finished) return
    const raw = line.trim().replace(/^data:\s*/, '')
    if (raw === '[DONE]') {
      finished = true
      return
    }
    if (!raw || /^(id|retry):/.test(raw)) return
    if (raw.startsWith(':') || raw.startsWith('event:')) return
    let data
    try {
      data = JSON.parse(raw)
    } catch {
      throw Error('Risposta JSON del provider non valida.')
    }
    if (data?.error) throw providerFailure(data)
    if (!data || typeof data !== 'object') throw Error('Risposta JSON del provider non valida.')
    const actual = data.modelVersion || data.model
    if (typeof actual === 'string' && /^[\w./:@+~-]{1,200}$/.test(actual)) model = actual
    if (isOllama && data.done) {
      const raw: Array<[string, string]> = [
        ['totalMs', 'total_duration'],
        ['loadMs', 'load_duration'],
        ['promptEvalMs', 'prompt_eval_duration'],
        ['evalMs', 'eval_duration'],
        ['promptTokens', 'prompt_eval_count'],
        ['evalTokens', 'eval_count']
      ]
      const values: Record<string, number> = {}
      for (const [key, source] of raw) {
        const n = Number(data[source])
        if (!Number.isFinite(n)) continue
        values[key] = key.endsWith('Tokens') ? n : Math.round((n / 1e6) * 10) / 10
      }
      if (Object.keys(values).length) metrics = values
    }
    const choice = data.choices?.[0]
    const msg = isOllama ? data.message : (choice?.delta ?? choice?.message)
    if (provider === 'gemini') {
      if (data.candidates?.[0]?.finishReason === 'MALFORMED_FUNCTION_CALL')
        throw Error('Il modello ha restituito parametri strumento non validi.')
      for (const part of data.candidates?.[0]?.content?.parts || []) {
        if (part.thought) continue
        emit(part.text)
        if (part.functionCall) {
          if (calls.length >= 18) throw Error('Indice chiamata non valido.')
          const { name, args } = part.functionCall
          calls.push({ type: 'function', function: { name, arguments: args ?? {} } })
        }
      }
      return
    }
    if (Array.isArray(msg?.content)) msg.content.forEach((part) => emit(part?.text))
    else emit(msg?.content)
    for (const [position, c] of (msg?.tool_calls || []).entries()) {
      const i = Number(c.index ?? c.function?.index ?? (isOllama ? calls.length : position))
      if (!Number.isInteger(i) || i < 0 || i >= 18) throw Error('Indice chiamata non valido.')
      calls[i] ||= { id: c.id || 'call_' + i, type: 'function', function: { name: '', arguments: '' } }
      if (c.id) calls[i].id = c.id
      if (c.function?.name) calls[i].function.name += c.function.name
      if (c.function?.arguments !== undefined)
        calls[i].function.arguments +=
          typeof c.function.arguments === 'string'
            ? c.function.arguments
            : JSON.stringify(c.function.arguments)
    }
  }
  if (!response.body) throw Error('Risposta vuota dal provider.')
  const reader = response.body.getReader()
  const cancel = () => {
    void reader.cancel().catch(() => {})
  }
  signal.addEventListener('abort', cancel, { once: true })
  try {
    let single = false
    while (!finished) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      bytes += value.byteLength
      if (bytes > 4000000) throw Error('Risposta troppo grande.')
      pending += decoder.decode(value, { stream: true })
      // Alcuni server ignorano stream e rispondono con un JSON su più righe.
      if (!isOllama && !single && /^\s*[{[]/.test(pending)) single = true
      if (single) continue
      const lines = pending.split(/\r?\n/)
      pending = lines.pop() || ''
      lines.forEach(accept)
    }
    if (finished) cancel()
    pending += decoder.decode()
    if (pending.trim()) accept(pending)
  } catch (e) {
    void reader.cancel().catch(() => {})
    if (parent.aborted) throw Error('Generazione annullata.')
    if (signal.aborted) throw Error('Tempo di generazione superato.')
    throw e
  } finally {
    signal.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
  const toolCalls = calls
    .filter(Boolean)
    .map((c) => ({ ...c, function: { ...c.function, arguments: parseArgs(c.function.arguments || '{}') } }))
  return { text: text.trim(), toolCalls, ...(model ? { model } : {}), ...(metrics ? { metrics } : {}) }
}
