const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')

function load(fetchImpl = () => assert.fail('Fetch inatteso')) {
  const bundle = esbuild.buildSync({
    stdin: {
      resolveDir: process.cwd(),
      contents: ['telemetry', 'operational-knowledge', 'brain-router', 'model']
        .map((name) => "export * from './src/main/" + name + "'")
        .join('\n')
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    external: ['electron', 'koffi']
  }).outputFiles[0].text
  const m = { exports: {} }
  new Function('module', 'require', 'globalThis', bundle)(
    m,
    (id) => (id === 'electron' || id === 'koffi' ? {} : require(id)),
    Object.assign(Object.create(globalThis), { fetch: fetchImpl })
  )
  return m.exports
}

const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-tel-int-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

const runtimeState = () => ({
  status: { ready: true, model: 'm1', provider: 'ollama', models: [{ id: 'm1' }] },
  routing: { provider: 'openrouter', model: 'free-model', mode: 'free' },
  tools: [{ name: 'pc_info' }],
  operations: [],
  recentErrors: [],
  providers: [{ id: 'openrouter', name: 'OpenRouter Free', model: 'free-model', enabled: true, hasKey: true }],
  version: '3.1.1'
})

test('Telemetria runModel: fallback multi-provider tracciato con ID richiesta e conoscenza iniettata', async (t) => {
  const dir = temp(t)
  const bodies = []
  const fetchMock = async (url, init) => {
    const body = JSON.parse(init.body)
    bodies.push(body)
    if (bodies.length === 1) throw new TypeError('fetch failed')
    return Response.json({ choices: [{ message: { content: 'Risposta verificata.' } }] })
  }
  const m = load(fetchMock)
  const knowledge = new m.OperationalKnowledge(path.join(dir, 'knowledge.json'), {
    state: runtimeState
  })
  const pool = new m.BrainPool(async () => 'key', fetchMock)
  const cfg = m.brainConfig({
    mode: 'free',
    providers: [
      { id: 'groq', enabled: true, model: 'llama-3.3-70b-versatile', encrypted: 'cipher' },
      { id: 'openrouter', enabled: true, model: 'openrouter/free', encrypted: 'cipher' }
    ]
  })
  await m.configureBrains(cfg, pool, () => {})
  const started = Date.now()
  const record = m.telemetry.begin({ source: 'test-runmodel' }, undefined, started)
  const result = await m.runModel(
    {
      text: 'Spiega come funziona il sistema di memoria di IRIS, in particolare LivingMemory e MemoryStore.',
      context: [],
      knowledge,
      telemetryRecord: record,
      requestStartedAt: started
    },
    () => {},
    async () => assert.fail('Tool inatteso')
  )
  assert.equal(result.text, 'Risposta verificata.')
  assert.equal(result.requestId, record.id)
  assert.equal(result.routing.provider, 'OpenRouter Free')
  assert.equal(m.telemetry.get(record.id).status, 'ok')
  assert.equal(result.telemetry.modelCalls, 2)
  const providerPhases = result.telemetry.phases.filter((p) => p.kind === 'provider')
  assert.equal(providerPhases.length, 2)
  assert.equal(providerPhases[0].ok, false)
  assert.match(providerPhases[0].error, /fetch failed|connessione non riuscita/)
  assert.equal(providerPhases[1].ok, true)
  assert.equal(providerPhases[1].provider, 'OpenRouter Free')
  assert.equal(providerPhases[1].model, 'openrouter/free')
  assert.ok(result.telemetry.events.some((e) => e.kind === 'route'))
  assert.ok(result.telemetry.events.some((e) => e.kind === 'fallback'))
  assert.ok(result.telemetry.totalMs >= 0)
  assert.ok(result.telemetry.providerMs >= 0)
  assert.equal(result.telemetry.toolCalls, 0)
  assert.ok(bodies.length >= 2)
  const sent = JSON.stringify(bodies)
  assert.match(sent, /Conoscenza operativa interna di IRIS/)
  assert.match(sent, /LivingMemory/)
  assert.match(sent, /MemoryStore/)
  assert.ok(knowledge.get('runtime.state'), 'Lo stato runtime va aggiornato dopo la richiesta')
  assert.equal(knowledge.get('runtime.state').source, 'runtime')
})

test('Telemetria runModel: ciclo con strumento separa tempo provider e tool e aggiorna la conoscenza', async (t) => {
  const dir = temp(t)
  const m = load()
  const bodies = []
  let calls = 0
  const pool = new m.BrainPool(async () => 'key', async (url, init) => {
    bodies.push(JSON.parse(init.body))
    calls += 1
    const part = calls === 1 ? { functionCall: { name: 'pc_info', args: {} } } : { text: 'Stato verificato.' }
    return new Response('data: ' + JSON.stringify({ candidates: [{ content: { parts: [part] } }] }) + '\n')
  })
  const knowledge = new m.OperationalKnowledge(path.join(dir, 'knowledge.json'), {
    state: runtimeState
  })
  const cfg = m.brainConfig({ mode: 'free', providers: [{ id: 'gemini', enabled: true, encrypted: 'cipher' }] })
  await m.configureBrains(cfg, pool, () => {})
  const record = m.telemetry.begin({ source: 'test-tool' })
  let toolCalls = 0
  const result = await m.runModel(
    {
      text: 'Stato PC',
      context: [],
      knowledge,
      telemetryRecord: record,
      availableTools: [{ name: 'pc_info', description: 'Stato PC', schema: { type: 'object', properties: {} } }]
    },
    () => {},
    async (name) => {
      toolCalls += 1
      assert.equal(name, 'pc_info')
      return { status: 'ok', result: { verified: true, stato: 'ok' } }
    }
  )
  assert.equal(toolCalls, 1)
  assert.equal(result.text, 'Stato verificato.')
  assert.equal(result.requestId, record.id)
  const tel = result.telemetry
  assert.equal(tel.status, 'ok')
  assert.equal(tel.cycles, 2)
  assert.equal(tel.toolCalls, 1)
  assert.equal(tel.modelCalls, 2)
  const toolPhases = tel.phases.filter((p) => p.kind === 'tool')
  assert.equal(toolPhases.length, 1)
  assert.equal(toolPhases[0].name, 'pc_info')
  assert.equal(toolPhases[0].ok, true)
  assert.ok(toolPhases[0].endedAt >= toolPhases[0].startedAt)
  const providerPhases = tel.phases.filter((p) => p.kind === 'provider')
  assert.equal(providerPhases.length, 2)
  assert.ok(providerPhases.every((p) => p.ok === true))
  assert.ok(tel.providerMs >= 0)
  assert.ok(tel.toolMs >= 0)
  assert.ok(tel.totalMs >= tel.toolMs)
  assert.ok(bodies.length >= 2)
  const activity = knowledge.get('runtime.activity')
  assert.ok(activity)
  assert.match(activity.text, /Ultimo strumento: pc_info · stato ok/)
  assert.ok(knowledge.get('runtime.state'))
})

test('Telemetria runModel: richieste senza conoscenza pertinente non aggiungono contesto operativo', async (t) => {
  const dir = temp(t)
  const m = load()
  const bodies = []
  const pool = new m.BrainPool(async () => 'key', async (url, init) => {
    bodies.push(JSON.parse(init.body))
    return Response.json({ choices: [{ message: { content: '120' } }] })
  })
  const knowledge = new m.OperationalKnowledge(path.join(dir, 'knowledge.json'), {
    state: runtimeState
  })
  const cfg = m.brainConfig({ mode: 'free', providers: [{ id: 'groq', enabled: true, encrypted: 'cipher' }] })
  await m.configureBrains(cfg, pool, () => {})
  const result = await m.runModel(
    { text: 'Quanto fa 15 × 8?', context: [], knowledge },
    () => {},
    async () => assert.fail('Tool inatteso')
  )
  assert.equal(result.text, '120')
  assert.match(result.requestId, /^req-/)
  assert.equal(result.telemetry.status, 'ok')
  assert.ok(bodies.length >= 1)
  assert.doesNotMatch(JSON.stringify(bodies), /Conoscenza operativa interna/)
  assert.equal(m.telemetry.get(result.requestId).id, result.requestId)
})

test('Telemetria runModel: ricordi locali assenti dal cloud ma presenti nel fallback locale', async (t) => {
  const cloudBodies = []
  const localBodies = []
  const fetchMock = async (url, init) => {
    if (String(url).includes('/api/tags')) return Response.json({ models: [{ name: 'qwen3:8b' }] })
    if (String(url).includes('/api/show')) return Response.json({})
    if (String(url).includes('/api/chat')) {
      localBodies.push(JSON.parse(init.body))
      return new Response(JSON.stringify({ message: { content: 'Ricordo locale.' } }) + '\n')
    }
    cloudBodies.push(JSON.parse(init.body))
    return new Response('', { status: 503 })
  }
  const m2 = load(fetchMock)
  const pool = new m2.BrainPool(async () => 'key', fetchMock)
  const cfg = m2.brainConfig({
    mode: 'hybrid',
    ollamaBaseUrl: 'http://127.0.0.1:11434',
    providers: [{ id: 'groq', enabled: true, model: 'llama-3.3-70b-versatile', encrypted: 'cipher' }]
  })
  await m2.configureBrains(cfg, pool, () => {})
  let privateData
  const result = await m2.runModel(
    {
      text: 'Qual è il mio colore di prova?',
      memories: [{ fact: 'Il colore di prova è zaffiro segreto' }],
      profile: 'Profilo con zaffiro segreto',
      context: []
    },
    () => {},
    async () => assert.fail('Tool inatteso')
  )
  assert.equal(result.text, 'Ricordo locale.')
  assert.match(JSON.stringify(localBodies), /zaffiro segreto/)
  assert.match(JSON.stringify(localBodies), /Dati di contesto locale/)
  assert.doesNotMatch(JSON.stringify(cloudBodies), /zaffiro segreto/)
  assert.doesNotMatch(JSON.stringify(cloudBodies), /Dati di contesto locale/)
  assert.equal(result.routing.provider, 'ollama')
  assert.ok(result.telemetry.phases.some((p) => p.kind === 'provider' && p.provider === 'ollama' && p.ok === true))
})
