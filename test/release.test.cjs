const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const { execFileSync } = require('node:child_process')
const esbuild = require('esbuild')
const read = (file) => fs.readFileSync(file, 'utf8')
function load(file) {
  const mod = new Module(path.resolve(file))
  const code = esbuild.buildSync({
    entryPoints: [file],
    write: false,
    bundle: true,
    platform: 'node',
    format: 'cjs'
  })
  mod._compile(code.outputFiles[0].text, path.resolve(file))
  return mod.exports
}
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-release-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
const { registerWeather, DEFAULT_CITY } = load('src/main/weather.ts')
const { toolInstructions, parseCall, definitions } = load('src/main/chat-tools.ts')
const { localIntent, speechSegments, playSpeech } = load('src/renderer/src/services/Iris-voice-ai.ts')
const { MemoryStore } = load('src/main/logic/memory-store.ts')
const { assessRequest, assessTerminal, ApprovalStore } = load('src/main/permissions.ts')
const { registerPcTools, excludedDirectory } = load('src/main/pc-tools.ts')

test('Meteo automatico, registro dinamico e stesso schema per chiamate native e JSON', async () => {
  assert.equal(DEFAULT_CITY, 'San Giovanni Rotondo')
  for (const s of ['meteo?', 'che tempo fa?', 'Iris, meteo oggi'])
    assert.deepEqual(localIntent(s), ['weather', ''])
  assert.deepEqual(localIntent('Meteo a Milano?'), ['weather', 'milano'])
  const registry = new ToolRegistry()
  assert.doesNotMatch(toolInstructions(registry.list()), /weather/)
  registerWeather(registry)
  const tools = registry.list()
  assert.match(toolInstructions(tools), /San Giovanni Rotondo/)
  assert.deepEqual(definitions(tools)[0].function.parameters.required, [])
  const native = parseCall('', [{ function: { name: 'weather', arguments: '{}' } }], tools)
  const json = parseCall('{"iris_tool_call":{"name":"weather","arguments":{}}}', [], tools)
  assert.deepEqual(json, native)
  const gateway = new ToolGateway(registry)
  const preview = await gateway.execute(json.name, json.args, { dryRun: true })
  assert.equal(preview.preview.località, DEFAULT_CITY)
  for (const args of [null, [], { city: 1 }, { city: 'a'.repeat(91) }, { approved: true }]) {
    assert.throws(() =>
      parseCall(JSON.stringify({ iris_tool_call: { name: 'weather', arguments: args } }), [], tools)
    )
    assert.throws(() => parseCall('', [{ function: { name: 'weather', arguments: args } }], tools))
  }
  assert.throws(() => parseCall('{"iris_tool_call":{"name":"weather","arguments":{}},"approved":true}', [], tools))
  registry.unregister('weather')
  assert.throws(() => parseCall('', [{ function: { name: 'forged', arguments: {} } }], tools))
  assert.equal((await gateway.execute(native.name, {})).status, 'error')
})

test('Meteo dal modello: località non richiesta scartata, località esplicita mantenuta', async () => {
  const registry = new ToolRegistry()
  const cities = []
  registry.register({
    name: 'weather',
    description: 'Meteo',
    category: 'network',
    agent: 'Research Agent',
    params: { city: { type: 'string', description: 'Località', maxLength: 90 } },
    async run({ city }) {
      cities.push(city || '')
      return { weather: 'sereno', verified: true }
    }
  })
  const gateway = new ToolGateway(registry)
  assert.equal((await gateway.execute('weather', { city: 'Roma' }, { fromModel: true, userText: 'meteo?' })).status, 'ok')
  assert.equal((await gateway.execute('weather', { city: 'Roma' }, { fromModel: true, userText: 'Meteo a Roma' })).status, 'ok')
  assert.equal((await gateway.execute('weather', { city: 'Roma, Italia' }, { fromModel: true, userText: 'Meteo a Roma' })).status, 'ok')
  assert.equal((await gateway.execute('weather', { city: 'Forli' }, { fromModel: true, userText: 'Meteo a Forlì' })).status, 'ok')
  assert.deepEqual(cities, ['', 'Roma', 'Roma, Italia', 'Forli'])
})

test('Ollama senza funzioni native ripiega sul protocollo strettamente validato', async () => {
  const { generate } = load('src/main/ai-engine.ts')
  const r = new ToolRegistry()
  registerWeather(r)
  const tools = r.list()
  const sent = []
  const result = await generate(
    { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434', id: 'local' },
    [{ role: 'system', content: toolInstructions(tools) }],
    {
      signal: new AbortController().signal,
      tools: definitions(tools),
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body)
        sent.push(body)
        if (body.tools) return new Response('unsupported', { status: 400 })
        return Response.json({ message: { content: '{"iris_tool_call":{"name":"weather","arguments":{}}}' } })
      }
    }
  )
  assert.equal(sent.length, 2)
  assert.match(sent[1].messages[0].content, /iris_tool_call/)
  assert.equal(parseCall(result.text, result.toolCalls, tools).name, 'weather')
})

test('Ricerca predefinita C: sola lettura, file e cartelle escluse .git e node_modules', async (t) => {
  const dir = temp(t)
  for (const folder of [
    'Windows',
    'WinSxS',
    '$Recycle.Bin',
    'System Volume Information',
    'ProgramData/Microsoft',
    'ProgramData/Altri',
    'AppData',
    '.git',
    'node_modules',
    'Program Files',
    'WindowsBackup',
    'IRIS-trovato'
  ]) {
    fs.mkdirSync(path.join(dir, folder), { recursive: true })
    fs.writeFileSync(path.join(dir, folder, 'trovato.txt'), 'OK')
  }
  const registry = new ToolRegistry()
  registerPcTools(registry)
  const gw = new ToolGateway(registry)
  const preview = await gw.execute('pc_search', { query: 'pagamento' }, { dryRun: true })
  assert.equal(preview.status, 'dry_run')
  assert.equal(preview.preview.cartella, 'C:\\')
  assert.equal(preview.assessment.risk, 'ordinary')
  const out = await gw.execute('pc_search', { path: dir, query: 'trovato' })
  assert.equal(out.status, 'ok', out.error)
  assert.equal(out.result.count, 6)
  assert.ok(out.result.results.every(f => !/\\(?:node_modules|\.git)\\/i.test(f)))
  assert.equal(out.result.results.some(excludedDirectory), false)
  assert.equal(out.result.results.includes(path.join(dir, 'IRIS-trovato')), true)
  assert.deepEqual(localIntent('Trova la cartella Foto'), ['files', 'foto'])
  assert.deepEqual(localIntent('Cerca file Piano in C:\\Documenti'), ['files', 'piano', 'C:\\Documenti'])
  assert.equal(assessRequest({ tool: 'pc_list', args: { path: 'C:\\' } }).risk, 'ordinary')
  assert.equal(assessRequest({ tool: 'pc_write', args: { path: 'C:\\IRIS\\..\\prova.txt' } }).risk, 'confirm')
  assert.equal(assessRequest({ tool: 'pc_read', args: { path: 'D:\\note.txt' } }).risk, 'blocked')
  assert.equal(assessRequest({ tool: 'pc_read', args: { path: 'C:\\dati.txt:stream' } }).risk, 'blocked')
  const c = new AbortController()
  c.abort()
  assert.equal((await gw.execute('pc_search', { query: 'abc' }, { signal: c.signal })).status, 'cancelled')
})

test('Ricerca chat Steam esegue pc_search sulla radice e trova SteamLibrary e cartelle giochi', async (t) => {
  const dir = temp(t)
  const steam = path.join(dir, 'Program Files (x86)', 'Steam', 'steamapps', 'common', 'Portal 2')
  const userLibrary = path.join(dir, 'Users', 'User', 'SteamLibrary', 'steamapps', 'common', 'Hades')
  fs.mkdirSync(steam, { recursive: true })
  fs.mkdirSync(userLibrary, { recursive: true })
  fs.writeFileSync(path.join(steam, process.env.IRIS_SAFE_TESTS ? 'steam.dat' : 'steam.exe'), '')
  fs.writeFileSync(path.join(userLibrary, process.env.IRIS_SAFE_TESTS ? 'Hades.dat' : 'Hades.exe'), '')
  assert.deepEqual(localIntent('Trova dove sono i giochi di Steam'), ['files', 'steam'])
  assert.deepEqual(localIntent('Dove si trova Steam?'), ['files', 'steam'])
  const registry = new ToolRegistry()
  registerPcTools(registry)
  const gateway = new ToolGateway(registry)
  const out = await gateway.execute('pc_search', { path: dir, query: 'steam', maxResults: 80 })
  assert.equal(out.status, 'ok', out.error)
  assert.ok(out.result.results.some((x) => x.includes('Program Files (x86)') && x.endsWith('Steam')))
  assert.ok(out.result.results.some((x) => x.includes('SteamLibrary')))
})

test('Chat apre Paint e mspaint tramite lo strumento pc_open_app autorizzato', async () => {
  const requested = []
  const registry = new ToolRegistry()
  registerPcTools(registry, { openApp: async (id) => { requested.push(id); return { ok: true, process: id, pid: requested.length } } })
  const gateway = new ToolGateway(registry)
  assert.deepEqual(localIntent('Apri Paint'), ['app', 'paint'])
  assert.deepEqual(localIntent('Apri mspaint'), ['app', 'paint'])
  for (const id of ['paint', 'blocco', 'calcolatrice', 'impostazioni', 'esplora'])
    assert.equal((await gateway.execute('pc_open_app', { id })).status, 'ok')
  assert.deepEqual(requested, ['paint', 'blocco', 'calcolatrice', 'impostazioni', 'esplora'])
  const main = read('src/main/index.ts')
  for (const token of ['System32', 'App Paths', 'HKCU', 'shell:AppsFolder', 'Microsoft.Paint_', 'Microsoft.WindowsNotepad_', 'Microsoft.WindowsCalculator_'])
    assert.ok(main.includes(token), 'Fallback Windows mancante: ' + token)
})

test('pc_open_app rifiuta il successo senza verifica reale di una finestra', async () => {
  const registry = new ToolRegistry()
  registerPcTools(registry, { openApp: async () => ({ ok: false }) })
  const gateway = new ToolGateway(registry)
  const result = await gateway.execute('pc_open_app', { id: 'app-che-non-esiste' })
  assert.notEqual(result.status, 'ok')
  assert.match(result.error || '', /Apertura non verificata/)
  const main = read('src/main/index.ts')
  assert.match(main, /SetForegroundWindow/)
  assert.match(main, /MainWindowHandle -eq \$h/)
  assert.match(main, /AddMilliseconds\(1000\)/)
  const { findAppCandidatesSync } = load('src/main/app-resolver.ts')
  const fixture = process.env.IRIS_SAFE_TESTS ? undefined : fs.mkdtempSync(path.join(os.tmpdir(), 'iris-notepad-resolve-'))
  const bin = fixture || path.join(process.env.SystemRoot,'System32')
  const notepad = path.join(bin, 'notepad.exe')
  if (fixture) fs.writeFileSync(path.join(fixture,'notepad.exe'), '')
  const candidates = findAppCandidatesSync('blocco note', {
    platform: 'win32',
    env: { PATH: bin, SystemRoot: 'C:\\Windows' },
    registryQuery: () => undefined
  })
  assert.ok(candidates.some((candidate) => candidate.target.toLowerCase() === notepad.toLowerCase()))
  if (fixture) fs.rmSync(fixture, { recursive: true, force: true })
})

test('pc_type non dichiara successo se il testo non è verificato e abilita la verifica accentata di Notepad', async () => {
  const { Win32Input, POWERSHELL_SCRIPT } = load('src/main/win32-input.ts')
  assert.match(POWERSHELL_SCRIPT, /SetForegroundWindow/)
  assert.match(POWERSHELL_SCRIPT, /clipboard-paste/)
  assert.match(POWERSHELL_SCRIPT, /Il testo non è stato verificato in Blocco note/)
  const registry = new ToolRegistry()
  registerPcTools(registry, { input: { typeText: async () => ({ applied: true, sent: 50 }) } })
  let out = await new ToolGateway(registry).execute('pc_type', { text: 'ciao' })
  assert.equal(out.status, 'error')
  assert.match(out.error || '', /testo non verificabile/)

  const verifiedRegistry = new (load('src/main/tools.ts').ToolRegistry)()
  registerPcTools(verifiedRegistry, { input: new Win32Input({
    runner: async (_file, _args, opts) => {
      assert.equal(opts.env.IRIS_INPUT_B64 !== undefined, true)
      const req = JSON.parse(Buffer.from(opts.env.IRIS_INPUT_B64, 'base64').toString('utf8'))
      assert.equal(req.app, 'notepad.exe')
      assert.match(req.text, /è/)
      return { code: 0, stdout: JSON.stringify({ ok: true, applied: true, cursor: { x: 1, y: 1 }, sent: req.text.length, method: 'clipboard-paste-verified', textVerified: true }) }
    }
  }) })
  out = await new ToolGateway(verifiedRegistry).execute('pc_type', { text: 'ciao frero questa è una prova con lettere accentate', app: 'notepad.exe' })
  assert.equal(out.status, 'ok', out.error)
  assert.equal(out.result.verified, true)
  assert.equal(out.result.method, 'clipboard-paste-verified')
})

test('Desktop pubblico e alias desktop risolvono nel Desktop utente e consentono scrittura/rimozione', async (t) => {
  const { localPath } = load('src/main/permissions.ts')
  const homeDesktop = path.join(os.homedir(), 'Desktop')
  const resolved = localPath('C:\\Users\\Public\\Desktop\\test_iris.txt')
  assert.equal(resolved.toLowerCase(), path.join(homeDesktop, 'test_iris.txt').toLowerCase())
  assert.equal(localPath('desktop/test_iris.txt').toLowerCase(), resolved.toLowerCase())
  fs.mkdirSync(homeDesktop, { recursive: true })
  const registry = new ToolRegistry()
  registerPcTools(registry)
  const write = registry.get('pc_write')
  const del = registry.get('pc_delete')
  const file = 'C:\\Users\\Public\\Desktop\\test_iris.txt'
  t.after(() => { try { fs.rmSync(resolved, { force: true }) } catch {} })
  const saved = await write.run({ path: file, content: 'IRIS Desktop OK', overwrite: true }, { signal: new AbortController().signal })
  assert.equal(saved.path.toLowerCase(), resolved.toLowerCase())
  assert.equal(fs.readFileSync(resolved, 'utf8'), 'IRIS Desktop OK')
  const removed = await del.run({ path: file }, { signal: new AbortController().signal })
  assert.equal(removed.deleted, true)
  assert.equal(fs.existsSync(resolved), false)
})

test('Auto-sviluppo riconosce richieste chat anche con refuso senza attivarle come apertura app', () => {
  assert.deepEqual(localIntent('auto svilutto?'), ['selfdev', ''])
  assert.deepEqual(localIntent('Auto sviluppo src/main/index.ts: aggiungi un messaggio di stato'), [
    'selfdev',
    'src/main/index.ts: aggiungi un messaggio di stato'
  ])
  assert.equal(localIntent('apri applicazione auto svilutto'), null)
  assert.match(read('src/main/index.ts'), /handle\('selfdev-chat'/)
  assert.match(read('src/preload.cjs'), /selfdev-chat/)
})

test('Memoria conserva lo storico, distingue negazioni, ambiti e preferenze compatibili', (t) => {
  const file = path.join(temp(t), 'items.json')
  const m = new MemoryStore(file)
  m.upsert({ fact: 'Vivo a Bari' })
  m.upsert({ fact: 'Abito a Torino', projectId: 'scuola' })
  const now = m.upsert({ fact: 'Ora abito a Roma' })
  assert.equal(m.list({}, true)[0].replacedBy, now.id)
  assert.equal(m.list().length, 2)
  m.upsert({ fact: 'Il mio colore preferito è blu' })
  m.upsert({ fact: 'Il mio colore preferito è verde' })
  m.upsert({ fact: 'Mi piace il jazz' })
  m.upsert({ fact: 'Mi piace il tè' })
  m.upsert({ fact: 'Non mi piace più il jazz' })
  assert.equal(m.list({}, true).length, 3)
  assert.equal(m.search('jazz')[0].fact, 'Non mi piace più il jazz')
  assert.equal(m.search('verde').length, 1)
  assert.equal(m.search('blu').length, 0)
  assert.equal(
    m.export().items.some((x) => x.archivedAt),
    false
  )
  const before = read(file)
  assert.throws(() => m.import([{ fact: 'ok' }, { fact: 'password: test' }]))
  assert.equal(read(file), before)
  assert.equal(new MemoryStore(file).list({}, true).length, 3)
})

test('Ricerca ibrida con sinonimi, coseno, ripiego offline e isolamento del contesto', async (t) => {
  const file = path.join(temp(t), 'items.json')
  const m = new MemoryStore(file, Date.now, async (input) => {
    assert.equal(input.includes('riservato'), false)
    return input.map((x) => (['orchestra', 'Violino'].includes(x) ? [0, 1] : [1, 0]))
  })
  m.upsert({ fact: 'Violino' })
  m.upsert({ fact: 'Uso un computer' })
  m.upsert({ fact: 'riservato', userId: 'utente2' })
  m.upsert({ fact: 'riservato', projectId: 'altro' })
  assert.equal((await m.hybrid('orchestra', {}, true))[0].fact, 'Violino')
  const offline = new MemoryStore(file, Date.now, async () => {
    throw Error('offline')
  })
  assert.equal((await offline.hybrid('portatile'))[0].fact, 'Uso un computer')
  assert.deepEqual(await m.hybrid('riservato', {}, true), [])
})

test('Revisione semantica limita gli aggiornamenti a citazioni verificabili', async (t) => {
  const file = path.join(temp(t), 'items.json')
  const m = new MemoryStore(file, Date.now, undefined, undefined, async () => ({
    index: 0,
    oldValue: '22',
    newValue: '21'
  }))
  m.upsert({ fact: 'La mia sveglia serale è alle 22' })
  await m.remember({ fact: 'Ho anticipato la sveglia alle 21' })
  assert.equal(m.list({}, true).length, 1)
  await m.remember({ fact: 'Il sole splende' })
  assert.equal(m.list().length, 2)
})

test('Tutti i 17 ruoli selezionano modelli locali validi, rispettando le preferenze', () => {
  const { AGENT_PROFILES, routeModel } = load('src/main/cognitive.ts')
  const models = ['chat:2b', 'coder:9b', 'vision:8b', 'embed:1b'].map((id) => ({
    provider: 'ollama',
    id,
    vision: id.startsWith('vision')
  }))
  assert.equal(AGENT_PROFILES.length, 17)
  for (const p of AGENT_PROFILES) {
    assert.equal(
      routeModel(p.name, models, { [p.id]: 'ollama:chat:2b' }),
      p.id === 'vision' ? models[2] : models[0]
    )
    assert.equal(
      routeModel(p.name, [models[0]], { [p.id]: 'missing' }),
      p.id === 'vision' ? undefined : models[0]
    )
    assert.notEqual(routeModel(p.name, models), models[3])
  }
  assert.equal(routeModel('Coding Agent', models), models[1])
  assert.equal(routeModel('Vision Agent', models), models[2])
  assert.equal(routeModel('Orchestrator Agent', models), models[0])
  assert.equal(routeModel('Orchestrator Agent', [models[2]]), undefined)
  assert.equal(routeModel('Research Agent', models), models[0])
  assert.throws(() => routeModel('Unknown', models))
})

test('TTS progressivo riproduce prima della sintesi successiva, rispetta ordine e stop', async () => {
  const trace = []
  const text = 'Prima frase. Seconda frase! Terza frase?'
  assert.equal(speechSegments(text).length, 3)
  let active = true
  await playSpeech(
    text,
    async (s) => {
      trace.push('s:' + s)
      return s
    },
    async (s) => {
      trace.push('p:' + s)
      await new Promise((resolve) => setImmediate(resolve))
      if (s.startsWith('Seconda')) active = false
    },
    () => active
  )
  assert.deepEqual(trace, [
    's:Prima frase.',
    'p:Prima frase.',
    's:Seconda frase!',
    'p:Seconda frase!',
    's:Terza frase?'
  ])
  assert.equal(speechSegments('A'.repeat(1700)).join('').length, 1700)
  assert.deepEqual(speechSegments('Ecco i punti:\n- Primo punto.\n- Secondo punto: https://example.test/a'), [
    'Ecco i punti: Primo punto.',
    'Secondo punto: link'
  ])
  await assert.rejects(
    playSpeech(
      'Uno. Due.',
      async () => {
        throw Error('errore voce')
      },
      async () => {},
      () => true
    ),
    /errore voce/
  )
})

test('IPC con corrispondenza biunivoca e verifica del frame anche nei moduli di persistenza', () => {
  const allowed = read('src/preload.cjs')
    .match(/'([^']+)'\.split/)[1]
    .split(' ')
  const all = fs
    .readdirSync('src/main', { recursive: true })
    .filter((x) => x.endsWith('.ts'))
    .map((x) => read(path.join('src/main', x)))
    .join('\n')
  const registered = [...all.matchAll(/\bhandle\(\s*'([^']+)'/g)].map((x) => x[1])
  assert.deepEqual(registered.sort(), allowed.sort())
  assert.equal(new Set(allowed).size, allowed.length)
  const code = read('src/main/index.ts')
  assert.match(code, /senderFrame === win\.webContents\.mainFrame/)
  assert.match(code, /if\s*\(!trusted\(e\)\)/)
  assert.match(code, /if\s*\(trusted\(e\)\)/)
  assert.equal((code.match(/ipcMain\.handle\(/g) || []).length, 1)
})

test('Nessuna approvazione mutabile, audit persistente senza dati, PowerShell vincolato', async (t) => {
  const a = new ApprovalStore()
  const args = { path: 'C:\\esempio.txt' }
  const pending = a.submit({ tool: 'pc_delete', args })
  args.path = 'altro'
  assert.equal(a.consume(pending.id).request.args.path, 'C:\\esempio.txt')
  assert.equal(assessTerminal('Get-Content C:\\prova.txt').risk, 'confirm')
  const registry = new ToolRegistry()
  registerPcTools(registry)
  const opts = { auditFile: path.join(temp(t), 'audit.json') }
  const gw = new ToolGateway(registry, opts)
  await gw.execute('pc_search', { query: 'ricerca-riservata' }, { dryRun: true })
  assert.doesNotMatch(read(opts.auditFile), /ricerca-riservata/)
  assert.equal(new ToolGateway(registry, opts).listOperations().length, 1)
})

test('Il token da solo non autorizza il processo, il rifiuto nativo lo consuma', async () => {
  const registry = new ToolRegistry()
  let executed = false
  registry.register(
    {
      name: 'plugin.demo.echo',
      category: 'plugin',
      description: 'Prova',
      agent: 'Demo',
      params: {},
      run: async () => {
        executed = true
        return true
      }
    },
    'plugin'
  )
  const gw = new ToolGateway(registry, {
    approve: async () => {
      throw Error('Annullato')
    }
  })
  const { status, approvalId } = await gw.execute('plugin.demo.echo', {})
  assert.equal(status, 'approval_required')
  assert.equal((await gw.runApproved(approvalId)).status, 'cancelled')
  assert.equal((await gw.runApproved(approvalId)).status, 'blocked')
  assert.equal(executed, false)
})

test('Interruzione visione invalida i risultati in corso e libera il contesto', async () => {
  const { VisionService } = load('src/main/vision.ts')
  const start = Promise.withResolvers()
  const v = new VisionService({
    activeWindow: async () => ({ title: 'Documento', process: 'notepad.exe' }),
    capture: async () => ({ image: 'test' }),
    ocr: async () => 'privato',
    analyze: async (image, text, win, signal) => {
      start.resolve()
      return new Promise((resolve) => signal.addEventListener('abort', () => resolve('risposta tardiva')))
    }
  })
  const pending = v.scanNow()
  await start.promise
  v.stop()
  const result = await pending
  assert.equal(result.active, false)
  assert.equal(result.lastText, '')
  assert.equal(result.visualSummary, '')
  const { keepAlive, memoryPressure } = load('src/main/model.ts')
  assert.equal(keepAlive('eco', false), 0)
  assert.equal(keepAlive('auto', false), '30s')
  assert.equal(keepAlive('high', false), '120s')
  assert.equal(keepAlive('high', true), 0)
  assert.equal(memoryPressure(50, 40), false)
  assert.equal(memoryPressure(82, 40), true)
  assert.equal(memoryPressure(50, 90), true)
})

test('Bozza locale vincolata al file scelto, senza scritture prima della verifica', async (t) => {
  const { draftChange } = load('src/main/selfdev.ts')
  const dir = temp(t)
  const name = process.env.IRIS_SAFE_TESTS ? 'src/draft.js' : 'README.md'
  fs.mkdirSync(path.dirname(path.join(dir,name)), { recursive:true })
  fs.writeFileSync(path.join(dir, name), 'Testo precedente')
  const edit = await draftChange(dir, name, 'Aggiorna', async () =>
    JSON.stringify({ before: 'precedente', after: 'nuovo' })
  )
  assert.equal(edit.content, 'Testo nuovo')
  assert.equal(read(path.join(dir, name)), 'Testo precedente')
  await assert.rejects(
    draftChange(dir, '../' + name, 'Aggiorna', async () => ''),
    /Percorso/
  )
})

test('Export eseguito in profilo temporaneo, ZIP integro in Documents e Desktop pulito', (t) => {
  const home = temp(t)
  fs.mkdirSync(path.join(home, 'Desktop'))
  const name = 'IRIS_FULL_SOURCE.zip'
  fs.writeFileSync(path.join(home, 'Desktop', name), 'precedente')
  const env = { ...process.env, USERPROFILE: home, HOME: home, PYTHONUTF8: '1' }
  const script = path.resolve('scripts/export_full_source.py')
  const content = execFileSync(
    'python',
    [
      '-c',
      [
        'import runpy, pathlib, os, zipfile, hashlib',
        'assert pathlib.Path.home().resolve()==pathlib.Path(os.environ["HOME"]).resolve()',
        'data=runpy.run_path(r"' + script + '")',
        'assert data["ARCHIVE"]==pathlib.Path.home()/"Documents"/"IRIS_Exports"/"IRIS_FULL_SOURCE.zip"',
        'data["main"]()',
        'z=zipfile.ZipFile(data["ARCHIVE"])',
        'assert z.testzip() is None and "src/main/index.ts" in z.namelist()',
        'assert not any(f.startswith(("node_modules/","models/","release/","dist/")) for f in z.namelist())'
      ].join('\n')
    ],
    { env, encoding: 'utf8', windowsHide: true }
  )
  assert.match(content, /SHA-256: [a-f0-9]{64}/)
  assert.equal(fs.existsSync(path.join(home, 'Desktop', name)), false)
  assert.equal(fs.existsSync(path.join(home, 'Documents', 'IRIS_Exports', name + '.sha256')), true)
})
