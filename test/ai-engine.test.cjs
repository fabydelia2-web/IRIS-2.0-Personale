const test = require('node:test')
const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const js = esbuild.buildSync({
  entryPoints: ['src/main/ai-engine.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false
}).outputFiles[0].text
const load = () => {
  const m = { exports: {} }
  new Function('module', 'require', 'fetch', js)(m, require, fetch)
  return m.exports
}

test('AI engine: rilevamento dinamico Ollama e LM Studio con dati di capacità disponibili', async () => {
  const { discoverModels } = load()
  const models = await discoverModels(async (url) =>
    url.endsWith('/api/tags')
      ? Response.json({ models: [{ name: 'qwen3:8b' }] })
      : url.endsWith('/api/show')
        ? Response.json({ model_info: { 'qwen3.context_length': 32768 } })
        : url.endsWith('/api/v0/models')
          ? Response.json({
              data: [{ id: 'local-vision', context_length: 65536, capabilities: ['vision', 'tools'] }]
            })
          : Response.json({ data: [{ id: 'local-vision' }] })
  )
  assert.equal(models.length, 2)
  assert.equal(models.find((m) => m.id === 'qwen3:8b').contextLength, 32768)
  assert.equal(models.find((m) => m.id === 'local-vision').tools, true)
})

test('AI engine: budget contesto, cronologia limitata e URL non sicuri rifiutati', async () => {
  const { contextBudget, compactHistory, generate } = load()
  assert.equal(
    contextBudget(
      { id: 'm', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', contextLength: 65536 },
      { freeRamGB: 18 }
    ),
    32768
  )
  assert.equal(
    contextBudget(
      { id: 'm', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', contextLength: 65536 },
      { freeRamGB: 26 },
      65536
    ),
    65536
  )
  assert.equal(
    contextBudget({ id: 'm', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' }, { freeRamGB: 32 }),
    8192
  )
  const messages = compactHistory(
    Array.from({ length: 60 }, (_, i) => ({ role: 'user', content: 'a'.repeat(1000) + i })),
    8192
  )
  assert.ok(messages.length < 60)
  await assert.rejects(
    generate({ id: 'm', provider: 'openai-compatible', baseUrl: 'http://example.com' }, [], {
      signal: new AbortController().signal
    }),
    /HTTP consentito solo/
  )
})

test('AI engine: streaming OpenAI-compatible e tool call native con argomenti JSON validati', async () => {
  const { generate } = load(),
    chunks = [],
    requests = []
  const lines = [
    'data: ' + JSON.stringify({ choices: [{ delta: { content: 'Risposta ' } }] }),
    'data: ' + JSON.stringify({ choices: [{ delta: { content: 'in streaming.' } }] }),
    'data: ' +
      JSON.stringify({
        choices: [
          { delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_', arguments: '{"path":' } }] } }
        ]
      }),
    'data: ' +
      JSON.stringify({
        choices: [
          { delta: { tool_calls: [{ index: 0, function: { name: 'file', arguments: '"C:\\\\note.txt"}' } }] } }
        ]
      }),
    'data: [DONE]'
  ].join('\n')
  const answer = await generate(
    { id: 'model', provider: 'openai-compatible', baseUrl: 'http://127.0.0.1:1234' },
    [{ role: 'user', content: 'ciao' }],
    {
      signal: new AbortController().signal,
      tools: [{ type: 'function', function: { name: 'read_file' } }],
      onToken: (s) => chunks.push(s),
      fetchImpl: async (url, init) => {
        requests.push([url, JSON.parse(init.body)])
        return new Response(lines, { headers: { 'Content-Type': 'text/event-stream' } })
      }
    }
  )
  assert.equal(answer.text, 'Risposta in streaming.')
  assert.deepEqual(chunks, ['Risposta ', 'in streaming.'])
  assert.equal(answer.toolCalls[0].function.name, 'read_file')
  assert.equal(answer.toolCalls[0].function.arguments.path, 'C:\\note.txt')
  assert.equal(requests[0][0], 'http://127.0.0.1:1234/v1/chat/completions')
  assert.equal(requests[0][1].stream, true)
})

test('AI engine: annullamento propagato al trasporto', async () => {
  const { generate } = load(),
    ctrl = new AbortController()
  const pending = generate({ id: 'm', provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' }, [], {
    signal: ctrl.signal,
    fetchImpl: (_url, init) =>
      new Promise((resolve, reject) =>
        init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
      )
  })
  ctrl.abort()
  await assert.rejects(pending, /Generazione annullata/)
})

test('AI engine: adapter tool calling valida rigorosamente nome, campi, tipi e obbligatorietà', () => {
  const { adaptToolResponse } = load()
  const definitions = [
    {
      function: {
        name: 'open_app',
        parameters: { type: 'object', properties: { app_name: { type: 'string' } }, required: ['app_name'] }
      }
    }
  ]
  assert.deepEqual(
    adaptToolResponse(
      '{"type":"tool_call","name":"open_app","arguments":{"app_name":"calcolatrice"}}',
      definitions
    ).function.arguments,
    { app_name: 'calcolatrice' }
  )
  assert.equal(
    adaptToolResponse('{"type":"tool_call","name":"pc_terminal","arguments":{"command":"x"}}', definitions),
    undefined
  )
  assert.equal(
    adaptToolResponse('{"type":"tool_call","name":"open_app","arguments":{"app_name":2}}', definitions),
    undefined
  )
  assert.equal(
    adaptToolResponse(
      '{"type":"tool_call","name":"open_app","arguments":{"app_name":"calc","extra":true}}',
      definitions
    ),
    undefined
  )
  assert.equal(adaptToolResponse('{not json}', definitions), undefined)
})
