const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')
const code = require('esbuild').buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      'model',
      'agent-loop',
      'agent-orchestrator',
      'chat-tools',
      'cognitive',
      'computer-agent',
      'online',
      'ai-engine',
      'task-queue',
      'logic/memory-store',
      'living-memory',
      'selfdev'
    ]
      .map((name) => "export * from './src/main/" + name + "'")
      .join('\n')
  },
  bundle: true,
  platform: 'node',
  external: ['electron'],
  write: false
}).outputFiles[0].text
const mod = { exports: {} }
new Function('module', 'require', code)(mod, (k) => (k === 'electron' ? {} : require(k)))
const {
  requestPlan,
  repeatedCall,
  compactHistory,
  runComputerAgent,
  OnlineChat,
  runModel,
  TaskQueue,
  createDelegator,
  MemoryStore,
  LivingMemory,
  cognitiveLoop,
  SelfDev
} = mod.exports
const signal = new AbortController().signal
function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-orch-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
test('Pianificazione leggera, limiti e richieste sensibili', () => {
  assert.equal(requestPlan('Ciao!').simple, true)
  assert.equal(requestPlan('Elimina il file').sensitive, true)
  assert.ok(
    requestPlan('Come funziona?').limit < requestPlan('Analizza il progetto e correggi gli errori').limit
  )
})
test('Il ciclo alternato si ferma prima della terza esecuzione anche con parametri riordinati', () => {
  const check = repeatedCall()
  for (let i = 0; i < 2; i++) {
    assert.equal(check('A', { x: 1, y: 2 }), false)
    assert.equal(check('B', {}), false)
  }
  assert.equal(check('A', { y: 2, x: 1 }), true)
})
test('Budget esaurito con verifica negativa non viene trasformato in successo', async () => {
  const tool = { name: 'pc_write', risk: 'write', schema: { properties: {} } }
  const out = await cognitiveLoop(
    [],
    [tool],
    signal,
    async () => ({ status: 'ok', result: { verified: false } }),
    async (final) => ({ text: final ? 'Fatto' : '{"iris_tool_call":{"name":"pc_write","arguments":{}}}' }),
    undefined,
    1
  )
  assert.match(out.text, /Verifica non riuscita/)
})
test('Contesto preserva sistema e rimuove scambi incompleti con strumenti', () => {
  const sys = { role: 'system', content: 'regole' },
    last = { role: 'user', content: 'continua' }
  const call = { role: 'assistant', content: '', tool_calls: [{ id: 'abc' }] }
  const result = { role: 'tool', tool_call_id: 'abc', content: 'a'.repeat(1000) }
  assert.deepEqual(compactHistory([sys, call, result, last], 100, 0), [sys, last])
  assert.deepEqual(compactHistory([sys, result, call, last], 500, 0), [sys, last])
  assert.deepEqual(compactHistory([sys, call, result, last], 500, 0), [sys, call, result, last])
})
test('Desktop invariato dopo click impedisce ripetizione e falso successo', async () => {
  for (const finish of [false, true]) {
    let count = 0
    const result = await runComputerAgent({
      goal: 'clicca',
      capture: async () => 'immagine',
      wait: async () => {},
      decide: async () =>
        finish && count
          ? { done: true, summary: 'Fatto' }
          : { done: false, action: { tool: 'pc_click', args: { x: 1, y: 2 } } },
      execute: async () => {
        count++
        return { status: 'ok', result: { verified: true } }
      }
    })
    assert.equal(count, 1)
    assert.equal(result.ok, false)
    assert.doesNotMatch(result.summary, /Fatto/)
  }
})
test('Delega usa dipendenze reali, deduplica e attende il revisore', async () => {
  const order = []
  const queue = new TaskQueue({
    concurrency: 3,
    runner: async (task) => {
      for (const id of task.dependsOn) assert.equal(queue.get(id).status, 'completed')
      order.push(task.role)
      return { answer: task.role }
    }
  })
  const first = { role: 'Research Agent', prompt: 'analizza' }
  const d = createDelegator({
    queue,
    plan: async () => [first, first, { role: 'File Agent', prompt: 'prepara', dependsOn: [0, 1] }]
  })
  const result = await d.delegate({ goal: 'analizza e prepara' })
  assert.deepEqual(order, ['Research Agent', 'File Agent', 'Verification Agent'])
  assert.equal(result.tasks.length, 3)
  assert.equal(queue.list().find((t) => t.role === 'File Agent').dependsOn.length, 1)
})
test('Annullamento durante la pianificazione non crea attività orfane', async () => {
  const c = new AbortController(),
    queue = new TaskQueue({ runner: async () => ({ answer: 'x' }) })
  const d = createDelegator({
    queue,
    plan: async () => {
      c.abort()
      return []
    }
  })
  await assert.rejects(d.delegate({ goal: 'progetto' }, { signal: c.signal }), { name: 'AbortError' })
  assert.equal(queue.list().length, 0)
})
test('Coda serializza i percorsi equivalenti Windows e lascia partire file indipendenti', async () => {
  const resolvers = []
  const queue = new TaskQueue({
    concurrency: 3,
    runner: () => new Promise((resolve) => resolvers.push(() => resolve({ answer: 'ok' })))
  })
  const add = (file) => queue.add({ kind: 'write', file, prompt: 'leggi' })
  const a = add('C:/Prova/a.txt'),
    b = add('c:\\prova\\A.txt'),
    c = add('C:/Prova/b.txt')
  assert.deepEqual([a.status, b.status, c.status], ['running', 'queued', 'running'])
  await new Promise(setImmediate)
  resolvers.shift()()
  await new Promise(setImmediate)
  assert.equal(b.status, 'running')
  resolvers.forEach((f) => f())
})
test('Ricerca offline premia il progetto attivo e scarta fatti senza corrispondenze', async (t) => {
  const root = temp(t),
    store = new MemoryStore(path.join(root, 'data.json'))
  store.upsert({ fact: 'prototipo globale' })
  store.upsert({ fact: 'prototipo locale', projectId: 'A', kind: 'project' })
  store.upsert({ fact: 'prototipo privato', projectId: 'B' })
  store.upsert({ fact: 'argomento diverso', projectId: 'A' })
  const rows = await store.hybrid('prototipo', { projectId: 'A' }, true)
  assert.deepEqual(
    rows.map((x) => x.fact),
    ['prototipo locale', 'prototipo globale']
  )
  const living = new LivingMemory(path.join(root, 'live.json'))
  living.remember('monitor blu')
  assert.deepEqual(living.relevant('ricetta pasta'), [])
})
test('API legacy su HTTP locale esegue due strumenti, conserva il contesto e trasmette i token', async (t) => {
  const requests = [],
    cities = [],
    chunks = []
  const server = http.createServer(async (req, res) => {
    let data = ''
    for await (const part of req) data += part
    requests.push(JSON.parse(data))
    const city = ['Roma', 'Torino'][requests.length - 1]
    const message = city
      ? {
          tool_calls: [
            { id: city, type: 'function', function: { name: 'weather', arguments: JSON.stringify({ city }) } }
          ]
        }
      : { content: 'Sintesi meteo' }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ model: 'adapter', choices: [{ message }] }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const legacy = new OnlineChat({
    active: 'custom',
    fallback: false,
    custom: { model: 'adapter', baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1' }
  })
  const weather = {
    name: 'weather',
    description: 'meteo',
    schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] }
  }
  const out = await runModel(
    { legacy, text: 'Meteo per Roma e Torino', context: [], profile: 'PRIVATO', availableTools: [weather] },
    (chunk) => chunks.push(chunk),
    async (name, args) => {
      cities.push(args.city)
      return { status: 'ok', result: { verified: true, city: args.city } }
    }
  )
  assert.deepEqual(cities, ['Roma', 'Torino'])
  assert.equal(out.text, 'Sintesi meteo')
  assert.equal(chunks.join(''), out.text)
  assert.equal(requests.length, 3)
  assert.match(JSON.stringify(requests.at(-1)), /Esito verificato/)
  assert.doesNotMatch(JSON.stringify(requests), /PRIVATO/)
})

test('Lo stesso effetto non viene rieseguito dopo un successo o un esito incerto', async () => {
  for (const verified of [true, false, null]) {
    const tools = [{ name: 'pc_write', risk: 'write', schema: { properties: {} } }]
    let actions = 0
    const reply = await cognitiveLoop(
      [],
      tools,
      signal,
      async () => {
        actions++
        return { status: 'ok', result: { verified } }
      },
      async (final) => ({
        text: final ? 'Completato' : '{"iris_tool_call":{"name":"pc_write","arguments":{}}}'
      })
    )
    assert.equal(actions, 1)
    if (verified !== true) assert.match(reply.text, /Verifica non riuscita/)
  }
})
test('Il progetto si riprende dopo riavvio e mantiene storia e ambito', async (t) => {
  const file = path.join(temp(t), 'memory.json')
  const store = new MemoryStore(file)
  const base = { kind: 'project', projectId: 'Alfa' }
  const old = store.upsert({ ...base, fact: 'modello', checkpoint: { state: 'bozza', next: 'revisione' } })
  store.upsert({
    ...base,
    fact: 'modello rivisto',
    checkpoint: { state: 'rivisto', next: 'test', files: 'a.ts', issues: 'uno', decisions: 'due' }
  })
  const restored = new MemoryStore(file)
  const query = 'Riprendi progetto Alfa'
  const rows = await restored.hybrid(query, { projectId: 'Alfa' }, true)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].checkpoint.next, 'test')
  assert.equal(restored.list(base, true)[0].id, old.id)
  assert.deepEqual(await restored.hybrid(query, { projectId: 'Beta' }, true), [])
  assert.throws(
    () => store.upsert({ ...base, fact: 'modello', checkpoint: { issues: 'password abc' } }),
    /sensibili/
  )
})
test('Una deduzione non archivia un fatto esplicito', (t) => {
  const store = new MemoryStore(path.join(temp(t), 'facts.json'))
  const first = store.upsert({ fact: 'Abito a Torino' })
  store.upsert({ fact: 'Abito a Roma', origin: 'inference' })
  assert.ok(store.list().some((x) => x.id === first.id))
})
test('SelfDev prepara due file coordinati con build e test reali e intercetta modifiche durante la copia', async (t) => {
  const root = temp(t),
    workRoot = temp(t)
  const put = (name, data) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), data)
  }
  put('package.json', '{}')
  put('src/main/a.js', "module.exports=require('./b')+1")
  put('src/main/b.js', 'module.exports=2')
  put('scripts/build.cjs', "require('../src/main/a')")
  put('test/unit.test.cjs', "require('node:assert/strict').equal(require('../src/main/a'),7)")
  const sd = new SelfDev({ projectRoot: root, workRoot })
  const generate = async (raw) => {
    const { plan, context } = JSON.parse(raw)
    assert.ok(plan.targets.includes('src/main/a.js'))
    assert.deepEqual(context.find((x) => x.path === 'src/main/a.js').dependencies, ['src/main/b.js'])
    return JSON.stringify({
      edits: [
        { path: 'src/main/a.js', before: '+1', after: '+3' },
        { path: 'src/main/b.js', before: '=2', after: '=4' }
      ]
    })
  }
  const p = await sd.improve('modifica src/main/a.js e src/main/b.js', generate)
  assert.equal(p.status, 'ready')
  assert.equal(p.changedFiles.length, 2)
  assert.equal(fs.readFileSync(path.join(root, 'src/main/b.js'), 'utf8'), 'module.exports=2')
  const isolate = sd.isolate.bind(sd)
  sd.isolate = async (id) => {
    const copy = await isolate(id)
    put('src/main/b.js', 'module.exports=8')
    return copy
  }
  await assert.rejects(sd.improve('modifica src/main/a.js e src/main/b.js', generate), /Sorgente cambiato/)
})
test('La coda propaga il fallimento anche se le dipendenze in attesa sono ordinate al contrario', async () => {
  const queue = new TaskQueue({
    concurrency: 1,
    runner: async () => {
      throw Error('interruzione')
    }
  })
  const first = queue.add({ kind: 'write', prompt: 'prima', priority: 2 })
  const second = queue.add({ kind: 'write', prompt: 'seconda', dependsOn: [first.id], priority: 2 })
  const third = queue.add({ kind: 'write', prompt: 'terza', dependsOn: [second.id], priority: 0 })
  await new Promise(setImmediate)
  assert.equal(third.status, 'error')
})

test('Computer Agent sospende il ciclo alla prima richiesta di consenso', async () => {
  let executed = 0
  const result = await runComputerAgent({
    goal: 'clicca',
    capture: async () => 'immagine',
    wait: async () => {},
    decide: async () => ({ action: { tool: 'pc_click', args: { x: 1, y: 2 } } }),
    execute: async () => {
      executed++
      return { status: 'approval_required', approvalId: '1234', assessment: { why: 'conferma' } }
    }
  })
  assert.equal(executed, 1)
  assert.equal(result.ok, false)
  assert.equal(result.action.approvalId, '1234')
})
test('Il canale online si adatta a un provider privo di streaming e tool nativi', async (t) => {
  const requests = []
  const server = http.createServer(async (req, res) => {
    let data = ''
    for await (const part of req) data += part
    const input = JSON.parse(data)
    requests.push(input)
    if (input.stream || input.tools) {
      res.writeHead(422)
      return res.end()
    }
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ choices: [{ message: { content: 'Risposta' } }] }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const legacy = new OnlineChat({
    active: 'custom',
    fallback: false,
    custom: { model: 'adapter', baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1' }
  })
  const turn = legacy.turn(() => {}, assert.fail)
  const messages = [
    { role: 'system', content: 'Istruzioni' },
    { role: 'user', content: 'Domanda' }
  ]
  const tools = [{ type: 'function', function: { name: 'weather', parameters: {} } }]
  const out = await turn(messages, tools, signal)
  assert.equal(out.text, 'Risposta')
  assert.match(requests.at(-1).messages[0].content, /iris_tool_call/)
  await turn(messages, tools, signal)
  assert.equal(requests.length, 4)
})
test('La preparazione vocale attende una frase e si annulla senza accodare altre sintesi', () => {
  const code = require('esbuild').buildSync({
    entryPoints: ['src/renderer/src/services/Iris-voice-ai.ts'],
    bundle: true,
    platform: 'node',
    write: false
  }).outputFiles[0].text
  const calls = []
  const module = { exports: {} }
  new Function('module', 'require', 'window', code)(module, require, {
    iris: { invoke: async (...a) => calls.push(a) }
  })
  const iris = new module.exports.IrisPersonalService({ level() {}, speaking() {} })
  const prefs = { voice: true, volume: 80, rate: 0 }
  iris.prepareVoice('Prima frase', prefs)
  assert.equal(calls.length, 0)
  iris.prepareVoice(' completa. Seconda frase', prefs)
  iris.prepareVoice(' completa. Terza frase.', prefs)
  assert.deepEqual(calls, [['synthesize', 'Prima frase completa.', 0]])
  iris.stopAllAudio()
  assert.equal(calls.at(-1)[0], 'stop-synthesis')
  assert.equal(iris.prepared, undefined)
})
