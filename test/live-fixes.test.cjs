const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')

const bundle = esbuild.buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      'pc-tools',
      'permissions',
      'tools',
      'living-memory',
      'model',
      'conversation-prompt',
      'chat-tools',
      'brain-router',
      'telegram-bridge',
      '../shared/voice-text'
    ]
      .map((name) => "export * from './src/main/" + name + "'")
      .join('\n')
  },
  bundle: true,
  platform: 'node',
  write: false,
  external: ['electron', 'koffi']
}).outputFiles[0].text
const mod = { exports: {} }
new Function('module', 'require', 'globalThis', bundle)(
  mod,
  (name) => (name === 'electron' ? {} : name === 'koffi' ? {} : require(name)),
  { fetch: () => assert.fail('Rete inattesa') }
)
const api = mod.exports

const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-live-fixes-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('pc_open_path apre percorsi reali, non matcha finestre aperte e propaga gli errori', async (t) => {
  const dir = temp(t)
  const file = path.join(dir, 'documento uno.txt')
  fs.writeFileSync(file, 'contenuto')
  const folder = path.join(dir, 'cartella')
  fs.mkdirSync(folder)
  const opened = []
  const apps = []
  const registry = new api.ToolRegistry()
  api.registerPcTools(registry, {
    openPath: async (target, select) => {
      opened.push({ target, select })
      return { ok: true }
    },
    openApp: async (id) => {
      apps.push(id)
      return { ok: true, opened: 'workspace - Esplora file', windowVerified: true }
    }
  })
  const gateway = new api.ToolGateway(registry)
  const fileResult = await gateway.execute('pc_open_path', { path: file })
  assert.equal(fileResult.status, 'ok', fileResult.error)
  assert.equal(fileResult.result.opened, true)
  assert.equal(fileResult.result.verified, true)
  assert.equal(fileResult.result.directory, false)
  assert.deepEqual(opened.at(-1), { target: path.win32.normalize(file), select: false })

  const routed = await gateway.execute('pc_open_app', { id: file })
  assert.equal(routed.status, 'ok', routed.error)
  assert.equal(routed.result.opened, true)
  assert.deepEqual(apps, [], 'Un percorso non deve passare da pc_open_app né matchare finestre già aperte')
  assert.equal(opened.at(-1).target, path.win32.normalize(file))

  const selected = await gateway.execute('pc_open_path', { path: folder, select: true })
  assert.equal(selected.status, 'ok', selected.error)
  assert.equal(selected.result.directory, true)
  assert.deepEqual(opened.at(-1), { target: path.win32.normalize(folder), select: true })

  const missing = await gateway.execute('pc_open_path', { path: path.join(dir, 'inesistente.txt') })
  assert.notEqual(missing.status, 'ok')
  assert.match(missing.error || '', /Percorso non trovato/)

  const failing = new api.ToolRegistry()
  api.registerPcTools(failing, { openPath: async () => ({ ok: false, error: 'Shell non disponibile' }) })
  const failed = await new api.ToolGateway(failing).execute('pc_open_path', { path: file })
  assert.notEqual(failed.status, 'ok')
  assert.match(failed.error || '', /Shell non disponibile/)

  const main = fs.readFileSync('src/main/index.ts', 'utf8')
  assert.match(main, /shell\.openPath\(target\)/)
  assert.match(main, /\/select,/)
})

test('Ricerca giochi Steam privilegia steamapps\\common e ignora la cartella pubblica vuota', async (t) => {
  const root = temp(t)
  const publicEmpty = path.join(root, 'Users', 'Public', 'Documents', 'Steam', 'steamapps', 'common')
  fs.mkdirSync(publicEmpty, { recursive: true })
  const steamRoot = path.join(root, 'Program Files (x86)', 'Steam')
  const common = path.join(steamRoot, 'steamapps', 'common')
  const portal = path.join(common, 'Portal 2')
  fs.mkdirSync(portal, { recursive: true })
  const library = path.join(root, 'SteamLibrary')
  const hades = path.join(library, 'steamapps', 'common', 'Hades')
  fs.mkdirSync(hades, { recursive: true })
  const vdfPath = path.join(steamRoot, 'steamapps', 'libraryfolders.vdf')
  fs.writeFileSync(
    vdfPath,
    '"libraryfolders"\n{\n  "1"\n  {\n    "path" "' + library.replace(/\\/g, '\\\\') + '"\n  }\n}\n'
  )

  const runner = async () => ({ code: -1, stdout: '', stderr: 'assente' })
  const result = await api.searchFiles(
    { path: root, query: 'steam', maxResults: 20 },
    new AbortController().signal,
    false,
    runner,
    { userText: 'Dove sono i giochi di Steam installati?' }
  )
  assert.equal(result.engine, 'Steam')
  assert.ok(result.results.includes(path.win32.normalize(common)))
  assert.ok(result.results.includes(path.win32.normalize(portal)))
  assert.ok(result.results.includes(path.win32.normalize(hades)))
  assert.equal(result.results.some((p) => /Public[\\/]Documents[\\/]Steam/i.test(p)), false)
})

test('LivingMemory salva lastResolvedPaths, li persiste e filtra «un altro» e Desktop', (t) => {
  const dir = temp(t)
  const file = path.join(dir, 'living.json')
  const memory = new api.LivingMemory(file)
  const desktopFile = path.join(os.homedir(), 'Desktop', 'proposta.txt')
  const gameB = 'C:\\Giochi\\Beta\\file.txt'
  const gameC = 'C:\\Giochi\\Gamma\\altro.txt'
  memory.observe('pc_search', { query: 'file' }, { results: [desktopFile, gameB, gameC], verified: true })
  assert.deepEqual(memory.lastResolvedPaths, [
    path.win32.normalize(desktopFile),
    path.win32.normalize(gameB),
    path.win32.normalize(gameC)
  ])

  const reloaded = new api.LivingMemory(file)
  assert.deepEqual(reloaded.lastResolvedPaths, memory.lastResolvedPaths)

  memory.exchange('PC', 'Dove sono i file?', `Ho trovato ${desktopFile} e ${gameB}.`)
  assert.deepEqual(memory.pathsForRequest('apri il percorso'), memory.lastResolvedPaths)
  assert.deepEqual(memory.pathsForRequest('un altro'), [path.win32.normalize(gameC)])
  assert.deepEqual(memory.pathsForRequest('uno che non sia sul desktop'), [
    path.win32.normalize(gameB),
    path.win32.normalize(gameC)
  ])

  memory.observe('pc_list', { path: 'C:\\Giochi' }, {
    path: 'C:\\Giochi',
    entries: [{ name: 'Nuovo.txt', type: 'file' }],
    verified: true
  })
  assert.deepEqual(memory.lastResolvedPaths, ['C:\\Giochi', 'C:\\Giochi\\Nuovo.txt'])
})

test('Interruzione: cancel() rilascia subito il lock di runModel e il turno successivo parte', async () => {
  let started = false
  let activeSignal
  const blocking = {
    turn: () => async (_messages, _tools, signal) => {
      started = true
      activeSignal = signal
      return await new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('interrotto')), { once: true })
      })
    }
  }
  const pending = api.runModel(
    {
      text: 'operazione lunga in corso',
      context: [],
      profile: '',
      thread: [],
      availableTools: [],
      legacy: blocking
    },
    undefined,
    undefined
  )
  for (let i = 0; i < 50 && !started; i++) await new Promise((r) => setImmediate(r))
  assert.equal(started, true)
  assert.equal(activeSignal.aborted, false)
  api.cancel()
  assert.equal(activeSignal.aborted, true)
  const second = await api.runModel(
    {
      text: 'secondo turno immediato',
      context: [],
      profile: '',
      thread: [],
      availableTools: [],
      legacy: { turn: () => async () => ({ text: 'Secondo turno ok' }) }
    },
    undefined,
    undefined
  )
  assert.equal(second.text, 'Secondo turno ok')
  const first = await pending
  assert.equal(first.cancelled, true)

  const main = fs.readFileSync('src/main/index.ts', 'utf8')
  const preload = fs.readFileSync('src/preload.cjs', 'utf8')
  assert.match(main, /const active = turnController\s+turnController = undefined\s+active\?\.abort\(\)/)
  assert.match(main, /handle\('abort-chat', stopTurn\)/)
  assert.match(preload, /abort-chat/)
})

test('Prompt condiviso: niente «Vuoi procedere?», subito pc_search e pc_open_path', () => {
  const prompt = api.conversationPrompt({ mode: 'chat', task: 'chat', tools: '' })
  assert.match(prompt, /non chiedere mai “Vuoi procedere\?”/)
  assert.match(prompt, /chiama subito pc_search/)
  assert.match(prompt, /usa sempre pc_open_path/)
  assert.match(prompt, /cartella Desktop/)

  const registry = new api.ToolRegistry()
  api.registerPcTools(registry)
  const tools = registry.list().filter((tool) => ['pc_search', 'pc_open_path'].includes(tool.name))
  const instructions = api.toolInstructions(tools, false)
  assert.match(instructions, /non chiedere mai “Vuoi procedere\?”/)
  assert.match(instructions, /pc_open_path/)
  assert.match(instructions, /Desktop/)
  assert.match(api.toolInstructions(registry.list().filter((t) => t.name === 'pc_search'), false), /pc_search/)

  const extras = api.localExtras(
    { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' },
    { windows: ['OpenCode'] },
    [],
    ['C:\\Giochi\\Gamma\\altro.txt']
  )
  assert.ok(extras.some((message) => /pc_open_path/.test(message.content)))
  assert.ok(extras.some((message) => /Giochi/.test(message.content)))
})

test('Permessi: memoria e apertura eseguibili restano confermati; percorsi non C restano bloccati', () => {
  assert.equal(api.assessRequest({ tool: 'memory_manage', args: { action: 'list' } }).risk, 'ordinary')
  assert.equal(api.assessRequest({ tool: 'memory_manage', args: { action: 'add', text: 'blu' } }).risk, 'confirm')
  assert.equal(api.assessRequest({ tool: 'memory_manage', args: { action: 'delete', id: 'x' } }).risk, 'confirm')

  const exe = 'C:\\IRIS\\installer.exe'
  assert.equal(api.assessRequest({ tool: 'pc_open_path', args: { path: exe } }).risk, 'confirm')
  assert.equal(api.assessRequest({ tool: 'pc_open_path', args: { path: exe } }, { autonomous: true }).risk, 'confirm')
  assert.equal(api.assessRequest({ tool: 'pc_open_path', args: { path: exe } }, { autonomy: true }).risk, 'confirm')
  assert.equal(
    api.assessRequest({ tool: 'pc_open_path', args: { path: 'C:\\IRIS\\documento.txt' } }, { autonomous: true }).risk,
    'ordinary'
  )
  assert.equal(api.assessRequest({ tool: 'pc_open_path', args: { path: 'D:\\Giochi\\documento.txt' } }).risk, 'blocked')
})

test('ToolGateway inoltra userText sia in esecuzione diretta sia dopo approvazione', async () => {
  const seen = []
  const registry = new api.ToolRegistry()
  registry.register({
    name: 'pc_read',
    description: 'Legge un file',
    category: 'files',
    agent: 'PC Agent',
    params: { path: { type: 'string', description: 'Percorso', required: true } },
    async run(args, ctx) {
      seen.push(ctx.userText)
      return { content: 'contenuto', verified: true }
    }
  })
  registry.register({
    name: 'pc_delete',
    description: 'Elimina un file',
    category: 'files',
    agent: 'PC Agent',
    risk: 'write',
    params: { path: { type: 'string', description: 'Percorso', required: true } },
    async run(args, ctx) {
      seen.push(ctx.userText)
      return { deleted: true, verified: true }
    }
  })
  const gateway = new api.ToolGateway(registry)
  const read = await gateway.execute(
    'pc_read',
    { path: 'C:\\IRIS\\test-utente.txt' },
    { fromModel: true, userText: 'Leggi il file di prova' }
  )
  assert.equal(read.status, 'ok', read.error)
  assert.equal(seen.at(-1), 'Leggi il file di prova')

  const pending = await gateway.execute(
    'pc_delete',
    { path: 'C:\\IRIS\\test-utente.txt' },
    { fromModel: true, userText: 'Elimina il file di prova' }
  )
  assert.equal(pending.status, 'approval_required')
  const approved = await gateway.runApproved(pending.approvalId)
  assert.equal(approved.status, 'ok', approved.error)
  assert.equal(seen.at(-1), 'Elimina il file di prova')
})

test('read_notes verificato e osservazione completa nel ciclo cognitivo', async () => {
  const tools = [
    {
      name: 'read_notes',
      description: 'Legge le note',
      risk: 'read',
      schema: { type: 'object', properties: { limit: { type: 'number' } }, required: [] }
    }
  ]
  let call = 0
  let observed = ''
  const messages = [{ role: 'system', content: 'Leggi le note correnti.' }]
  const result = await api.cognitiveLoop(
    messages,
    tools,
    new AbortController().signal,
    async (name, args) => {
      assert.equal(name, 'read_notes')
      assert.equal(args.limit, 1)
      return {
        status: 'ok',
        result: { count: 1, notes: [{ title: 'Colore', content: 'zaffiro 42' }], verified: true }
      }
    },
    async () => {
      if (call++ === 0)
        return { text: JSON.stringify({ iris_tool_call: { name: 'read_notes', arguments: { limit: 1 } } }) }
      observed = messages.at(-1).content
      return { text: 'La nota riporta zaffiro 42.' }
    }
  )
  assert.equal(result.text, 'La nota riporta zaffiro 42.')
  assert.match(observed, /Esito verificato/)
  assert.match(observed, /"result":\{"count":1/)
  assert.match(observed, /"after":\{"count":1/)
  assert.match(observed, /zaffiro 42/)
  assert.match(observed, /"verified":true/)
})

test('Osservazione: result con after resta incluso in result (semantica originale)', async () => {
  const tools = [
    {
      name: 'pc_write',
      description: 'Scrive un file',
      risk: 'write',
      schema: { type: 'object', properties: {}, required: [] }
    }
  ]
  let call = 0
  let observed = ''
  const messages = [{ role: 'system', content: 'Scrivi il file.' }]
  const result = await api.cognitiveLoop(
    messages,
    tools,
    new AbortController().signal,
    async () => ({
      status: 'ok',
      result: { path: 'C:\\nota.txt', before: 'vecchio', after: 'nuovo', verified: true }
    }),
    async () => {
      if (call++ === 0)
        return { text: JSON.stringify({ iris_tool_call: { name: 'pc_write', arguments: {} } }) }
      observed = messages.at(-1).content
      return { text: 'File scritto.' }
    }
  )
  assert.equal(result.text, 'File scritto.')
  assert.match(observed, /"result":\{"path":"C:\\\\nota\.txt","before":"vecchio","after":"nuovo","verified":true\}/)
})

test('memory_manage persiste sul bridge e aggiorna il percorso proposto', async (t) => {
  const dir = temp(t)
  const file = path.join(dir, 'living.json')
  const memory = new api.LivingMemory(file)
  const added = []
  const deleted = []
  const bridgeRows = []
  const registry = new api.ToolRegistry()
  memory.register(registry, {
    add: async (text) => {
      added.push(text)
      const row = { id: 'bridge-' + (bridgeRows.length + 1), fact: text }
      bridgeRows.push(row)
      return row
    },
    list: async () => bridgeRows,
    delete: async (id, text) => {
      deleted.push({ id, text })
      return true
    }
  })
  const gateway = new api.ToolGateway(registry)
  const add = await gateway.execute('memory_manage', { action: 'add', text: 'Preferisco il blu cobalto' })
  assert.equal(add.status, 'approval_required')
  const addedOutcome = await gateway.runApproved(add.approvalId)
  assert.equal(addedOutcome.status, 'ok', addedOutcome.error)
  assert.equal(added.length, 1)
  assert.match(added[0], /blu cobalto/i)
  assert.equal(addedOutcome.result.fact.id, 'bridge-1')

  bridgeRows.push({ id: 'bridge-2', fact: 'Preferisco il verde' })
  memory.remember('Preferisco il verde')
  const list = await gateway.execute('memory_manage', { action: 'list' })
  assert.equal(list.status, 'ok', list.error)
  assert.deepEqual(list.result.facts.map((f) => f.text), ['Preferisco il verde'])
  assert.deepEqual(list.result.memories.map((m) => m.fact), ['Preferisco il blu cobalto'])

  const stored = list.result.facts[0]
  const remove = await gateway.execute('memory_manage', { action: 'delete', id: stored.id })
  assert.equal(remove.status, 'approval_required')
  const removed = await gateway.runApproved(remove.approvalId)
  assert.equal(removed.status, 'ok', removed.error)
  assert.deepEqual(deleted[0], { id: stored.id, text: stored.text })

  const removeBridge = await gateway.execute('memory_manage', { action: 'delete', id: 'bridge-1' })
  assert.equal(removeBridge.status, 'approval_required')
  const removedBridge = await gateway.runApproved(removeBridge.approvalId)
  assert.equal(removedBridge.status, 'ok', removedBridge.error)
  assert.deepEqual(deleted[1], { id: 'bridge-1', text: undefined })

  const a = 'C:\\Giochi\\Alfa\\uno.txt'
  const b = 'C:\\Giochi\\Beta\\due.txt'
  const c = 'C:\\Giochi\\Gamma\\tre.txt'
  memory.observe('pc_search', { query: 'file' }, { results: [a, b], verified: true })
  memory.exchange('PC', 'Dove sono?', `Ho trovato ${a} e ${b}.`)
  const stateFile = file + '.paths.json'
  assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')).proposedPaths, [a, b])
  memory.observe('pc_search', { query: 'altri file' }, { results: [b, c], verified: true })
  assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')).proposedPaths, [])
  assert.deepEqual(memory.lastResolvedPaths, [b, c])
  memory.observe('pc_search', { query: 'vuoto' }, { results: [], verified: true })
  assert.deepEqual(memory.lastResolvedPaths, [])
  assert.deepEqual(new api.LivingMemory(file).lastResolvedPaths, [])
})

test('Telegram non chiede una seconda conferma al gateway dopo quella nativa', async () => {
  let confirms = 0
  let modalApprovals = 0
  let executed = 0
  const registry = new api.ToolRegistry()
  registry.register({
    name: 'pc_delete',
    description: 'Elimina un file',
    category: 'files',
    agent: 'PC Agent',
    risk: 'write',
    params: { path: { type: 'string', description: 'Percorso', required: true } },
    async run() {
      executed++
      return { deleted: true, verified: true }
    }
  })
  const gateway = new api.ToolGateway(registry, {
    approve: async () => {
      modalApprovals++
    }
  })
  const chat = api.telegramChat({
    gateway,
    confirm: async () => {
      confirms++
    },
    thread: () => [],
    record: () => () => {},
    legacy: async () => ({ text: '', toolCall: { name: 'pc_delete', args: { path: 'C:\\IRIS\\tmp\\x.txt' } } })
  })
  const answer = await chat('elimina il file di prova', new AbortController().signal, {})
  assert.equal(executed, 1)
  assert.equal(confirms, 1)
  assert.equal(modalApprovals, 0)
  assert.match(answer, /"deleted":true/)
})

test('Correzione vocale: «Chi ore sono?» torna «Che ore sono?»', () => {
  assert.equal(api.correctItalianTranscript('Chi ore sono?'), 'Che ore sono?')
  assert.equal(api.correctItalianTranscript('Ehi Iris, chi ore sono?'), 'che ore sono?')
  assert.equal(api.correctItalianTranscript('Che ore sono?'), 'Che ore sono?')
})

test('Moduli principali funzionano fuori da Electron senza caricare il pacchetto electron', async () => {
  const files = ['online', 'jobs', 'logic/notes-manager', 'logic/permanent-memory']
  const loaded = {}
  for (const file of files) {
    const result = esbuild.buildSync({
      entryPoints: ['src/main/' + file + '.ts'],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      write: false,
      external: ['koffi']
    })
    const out = { exports: {} }
    new Function('module', 'exports', 'require', '__filename', '__dirname', result.outputFiles[0].text)(
      Object.assign(out, { require }),
      out.exports,
      require,
      'probe.cjs',
      process.cwd()
    )
    loaded[file] = out.exports
  }
  assert.ok(loaded.online.OnlineChat)
  assert.ok(loaded.jobs.jobs)
  assert.throws(() => loaded['logic/notes-manager'].default({}), /Archivio note non disponibile fuori da Electron/)
  assert.throws(
    () => loaded['logic/permanent-memory'].default({}),
    /Protezione della memoria di Windows non disponibile/
  )
  await assert.rejects(
    loaded.online.updateConfig(structuredClone(loaded.online.defaults), {
      id: 'club',
      model: loaded.online.defaults.club.model,
      key: 'sk-test-key'
    }),
    /Protezione delle chiavi di Windows non disponibile/
  )
})

test('pc_open_path: eseguibili non richiesti bloccati, richiesti confermati, UNC/sistema/sensibili protetti', () => {
  const exe = 'C:\\IRIS\\installer.exe'
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: exe } },
      { fromModel: true, userRequest: 'apri il documento' }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: exe } },
      { fromModel: true, userRequest: 'apri installer.exe' }
    ).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: exe } },
      { fromModel: true, userRequest: 'apri installer.exe', autonomous: true }
    ).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: exe } },
      { fromModel: true, userRequest: 'apri installer.exe', autonomy: true }
    ).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: '\\\\server\\share\\doc.txt' } },
      { autonomous: true }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest({ tool: 'pc_open_path', args: { path: 'C:\\Windows\\win.ini' } }, { autonomous: true }).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_open_path', args: { path: 'C:\\Users\\User\\.ssh\\id_rsa' } },
      { autonomous: true }
    ).risk,
    'confirm'
  )

  // Simula un'unità D: esistente: pc_open_path può aprire documenti su dischi fissi,
  // mentre pc_read resta limitato a C:.
  const native = fs.realpathSync.native
  fs.realpathSync.native = (p) => path.win32.normalize(String(p))
  try {
    assert.equal(
      api.assessRequest({ tool: 'pc_open_path', args: { path: 'D:\\Documenti\\nota.txt' } }).risk,
      'ordinary'
    )
    assert.equal(
      api.assessRequest({ tool: 'pc_read', args: { path: 'D:\\Documenti\\nota.txt' } }).risk,
      'blocked'
    )
  } finally {
    fs.realpathSync.native = native
  }
})

test('memoria: intenzione esplicita automatica, modifica non richiesta confermata e forget locale', (t) => {
  assert.equal(
    api.assessRequest(
      { tool: 'memory_manage', args: { action: 'add', text: 'Preferisco il blu' } },
      { fromModel: true, userRequest: 'Ricorda che preferisco il blu' }
    ).risk,
    'ordinary'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'memory_manage', args: { action: 'add', text: 'Preferisco il blu' } },
      { fromModel: true, userRequest: 'Non dimenticare che preferisco il blu' }
    ).risk,
    'ordinary'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'memory_manage', args: { action: 'add', text: 'Preferisco il blu' } },
      { fromModel: true, userRequest: 'Ciao, come stai?' }
    ).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'memory_manage', args: { action: 'add', text: 'Preferisco il blu' } },
      { fromModel: true, userRequest: 'Non ricordare che preferisco il blu' }
    ).risk,
    'confirm'
  )
  assert.equal(api.assessRequest({ tool: 'memory_manage', args: { action: 'add', text: 'blu' } }).risk, 'confirm')
  assert.equal(
    api.assessRequest(
      { tool: 'memory_manage', args: { action: 'delete', id: 'x' } },
      { fromModel: true, userRequest: 'Ricorda di dimenticare quel fatto' }
    ).risk,
    'confirm'
  )

  const memory = new api.LivingMemory(path.join(temp(t), 'living.json'))
  const row = memory.remember('Preferisco il rosa')
  assert.equal(memory.forget(row.id), true)
  assert.equal(memory.recall('rosa').some((x) => x.id === row.id), false)
  assert.equal(memory.forget(row.id), false)
})

test('ToolGateway conserva fromModel e userText dopo approvazione e li inoltra a pc_search', async (t) => {
  const seen = []
  let modal = 0
  const registry = new api.ToolRegistry()
  registry.register({
    name: 'probe_confirm',
    description: 'Prova conferma',
    category: 'test',
    agent: 'PC Agent',
    params: {},
    async run(_args, ctx) {
      seen.push({ userText: ctx.userText, fromModel: ctx.fromModel })
      return { ok: true, verified: true }
    }
  })
  const gateway = new api.ToolGateway(registry, {
    approve: async () => {
      modal++
    }
  })
  const pending = await gateway.execute(
    'probe_confirm',
    {},
    { fromModel: true, userText: 'testo originale' }
  )
  assert.equal(pending.status, 'approval_required')
  const done = await gateway.runApproved(pending.approvalId, undefined, { confirmed: true })
  assert.equal(done.status, 'ok', done.error)
  assert.equal(modal, 0)
  assert.deepEqual(seen, [{ userText: 'testo originale', fromModel: true }])

  const root = path.join(temp(t), 'Steam')
  const game = path.join(root, 'steamapps', 'common', 'Portal 2')
  fs.mkdirSync(game, { recursive: true })
  const registryPc = new api.ToolRegistry()
  api.registerPcTools(registryPc)
  const gatewayPc = new api.ToolGateway(registryPc)
  const found = await gatewayPc.execute(
    'pc_search',
    { path: root, query: 'steam' },
    { fromModel: true, userText: 'Dove sono i giochi di Steam?' }
  )
  assert.equal(found.status, 'ok', found.error)
  assert.equal(found.result.engine, 'Steam')
  assert.ok(found.result.results.includes(path.win32.normalize(game)))
})

test('Telegram protegge file sensibili/di sistema e invii non richiesti dal modello', async (t) => {
  await assert.rejects(
    api.localDocument('C:\\Windows\\win.ini'),
    /File di sistema o con dati sensibili non consentito/
  )
  await assert.rejects(
    api.localDocument('C:\\Users\\User\\.ssh\\id_rsa'),
    /File di sistema o con dati sensibili non consentito/
  )
  const dir = temp(t)
  const file = path.join(dir, 'nota prova.txt')
  fs.writeFileSync(file, 'ok')
  assert.equal(path.win32.basename(await api.localDocument(file)), 'nota prova.txt')

  const secret = 'C:\\IRIS\\segreto.docx'
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'file', path: secret } },
      { fromModel: true, userRequest: 'mandami il file' }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'file', path: secret } },
      { fromModel: true, userRequest: 'mandami segreto.docx', autonomy: true }
    ).risk,
    'ordinary'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'screen' } },
      { fromModel: true, userRequest: 'che ore sono?' }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'screen' } },
      { fromModel: true, userRequest: 'mandami uno screenshot', autonomy: true }
    ).risk,
    'ordinary'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'phone_bridge', args: { action: 'file', path: secret } },
      { fromModel: true, userRequest: 'ciao', autonomy: true }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'phone_bridge', args: { action: 'file', path: secret } },
      { fromModel: true, userRequest: 'condividi segreto.docx' }
    ).risk,
    'confirm'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'phone_bridge', args: { action: 'file', path: secret } },
      { fromModel: true, userRequest: 'condividi segreto.docx', autonomy: true }
    ).risk,
    'ordinary'
  )
  const tricky = 'C:\\IRIS\\file-da-non-inviare.txt'
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'file', path: tricky } },
      { fromModel: true, userRequest: 'mandami file-da-non-inviare.txt', autonomy: true }
    ).risk,
    'ordinary'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'telegram_send', args: { action: 'file', path: tricky } },
      { fromModel: true, userRequest: 'non mandare file-da-non-inviare.txt', autonomy: true }
    ).risk,
    'blocked'
  )
  for (const [tool, args, request] of [
    ['telegram_send', { action: 'file', path: secret }, 'non inviare segreto.docx'],
    ['telegram_send', { action: 'file', path: secret }, 'non mandare il file segreto.docx'],
    ['telegram_send', { action: 'screen' }, 'non fare screenshot'],
    ['telegram_send', { action: 'screen' }, 'senza mostrarmi lo schermo'],
    ['phone_bridge', { action: 'file', path: secret }, 'non condividere segreto.docx']
  ])
    assert.equal(
      api.assessRequest({ tool, args }, { fromModel: true, userRequest: request, autonomy: true }).risk,
      'blocked',
      tool + ' · ' + request
    )
  assert.equal(api.assessRequest({ tool: 'telegram_send', args: {} }, { autonomy: true }).risk, 'ordinary')
  assert.equal(api.assessRequest({ tool: 'phone_bridge', args: {} }, { autonomy: true }).risk, 'ordinary')
  assert.equal(
    api.assessRequest(
      { tool: 'pc_delete', args: { path: 'C:\\IRIS\\a.txt' } },
      { fromModel: true, userRequest: 'Non eliminare C:\\IRIS\\a.txt', autonomy: true }
    ).risk,
    'blocked'
  )
  assert.equal(
    api.assessRequest(
      { tool: 'pc_delete', args: { path: 'C:\\IRIS\\file-da-non-eliminare.txt' } },
      { fromModel: true, userRequest: 'Elimina il file C:\\IRIS\\file-da-non-eliminare.txt' }
    ).risk,
    'confirm'
  )
})

test('Memoria permanente: scope predefinito senza fughe e memory-delete notifica onDelete', async (t) => {
  const dir = temp(t)
  const result = esbuild.buildSync({
    entryPoints: ['src/main/logic/permanent-memory.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false
  })
  const safeStorage = {
    encryptString: (s) => Buffer.from('enc:' + s),
    decryptString: (b) => b.toString().slice(4)
  }
  const mod = { exports: {} }
  new Function('module', 'require', result.outputFiles[0].text)(mod, (name) =>
    name === 'electron' ? { safeStorage } : require(name)
  )
  const handlers = {}
  const deleted = []
  const store = mod.exports.default({
    ipcMain: {
      handle: (name, fn) => {
        handlers[name] = fn
      }
    },
    app: { getPath: () => dir },
    onDelete: (id, fact) => deleted.push({ id, fact })
  })
  store.upsert({ fact: 'Preferisco il blu', kind: 'preference' })
  store.upsert({ fact: 'Ricordo di progetto', projectId: 'p1' })
  store.upsert({ fact: 'Ricordo di chat', chatId: 'c1' })
  store.upsert({ fact: 'Ricordo altro utente', userId: 'u2' })
  assert.deepEqual(
    mod.exports.defaultScopeMemories(store).map((x) => x.fact),
    ['Preferisco il blu']
  )
  assert.deepEqual(
    mod.exports.defaultScopeMemories(store, 'blu').map((x) => x.fact),
    ['Preferisco il blu']
  )
  const item = mod.exports.defaultScopeMemories(store)[0]
  assert.equal(handlers['memory-delete']({}, item.id), true)
  assert.deepEqual(deleted, [{ id: item.id, fact: 'Preferisco il blu' }])
  assert.equal(mod.exports.defaultScopeMemories(store).length, 0)
})

test('P2: cancel pulisce i turni in pausa, approveTurn/forgetApproval restano operativi e selfdev-chat conferma', async () => {
  const model = fs.readFileSync('src/main/model.ts', 'utf8')
  const cancelBody = model.slice(model.indexOf('export function cancel()'), model.indexOf('export function closeModel()'))
  assert.match(cancelBody, /for \(const pending of paused\.values\(\)\) pending\.listener\.abort\(\)/)
  assert.match(cancelBody, /paused\.clear\(\)/)

  api.forgetApproval('approvazione-inesistente')
  let forwarded = 0
  const outcome = await api.approveTurn('approvazione-inesistente', async () => {
    forwarded++
    return { status: 'ok', result: { verified: true } }
  })
  assert.equal(forwarded, 1)
  assert.equal(outcome.status, 'ok')

  const main = fs.readFileSync('src/main/index.ts', 'utf8')
  const start = main.indexOf("handle('selfdev-chat'")
  assert.ok(start >= 0)
  const selfdev = main.slice(start, main.indexOf("handle('", start + 1))
  assert.match(selfdev, /runApproved\(/)
  assert.doesNotMatch(selfdev, /confirmed:\s*true/)
})

test('richieste esplicite: memoria, note, agenda ed eliminazione usano lo strumento anche se il modello risponde a parole', async () => {
  const tools = [
    {
      name: 'memory_manage',
      description: 'Memoria',
      risk: 'write',
      schema: {
        type: 'object',
        properties: { action: { type: 'string' }, text: { type: 'string' } },
        required: ['action']
      }
    },
    {
      name: 'read_notes',
      description: 'Note',
      risk: 'read',
      schema: { type: 'object', properties: {}, required: [] }
    },
    {
      name: 'read_agenda',
      description: 'Agenda',
      risk: 'read',
      schema: { type: 'object', properties: {}, required: [] }
    },
    {
      name: 'pc_delete',
      description: 'Elimina',
      risk: 'sensitive',
      schema: {
        type: 'object',
        properties: { path: { type: 'string' } },
        required: ['path']
      }
    }
  ]
  const target = 'C:\\Temp\\file-da-non-eliminare.txt'
  for (const [request, expected, resultData, expectedArgs] of [
    [
      'Ricorda che preferisco il blu',
      'memory_manage',
      { fact: { id: 'm1', text: 'preferisco il blu' }, verified: true },
      { action: 'add', text: 'preferisco il blu' }
    ],
    ['Leggi le note', 'read_notes', { count: 1, notes: [{ title: 'Colore', content: 'zaffiro 42' }], verified: true }],
    ['Agenda', 'read_agenda', { count: 1, items: [{ title: 'Prendi i libri' }], verified: true }],
    [
      'Elimina il file ' + target,
      'pc_delete',
      { path: target, deleted: true, verified: true },
      { path: target }
    ]
  ]) {
    const calls = []
    const messages = [{ role: 'user', content: request }]
    const result = await api.cognitiveLoop(
      messages,
      tools,
      new AbortController().signal,
      async (name, args) => {
        calls.push({ name, args })
        return { status: 'ok', result: resultData }
      },
      async () => ({ text: 'Fatto.' })
    )
    assert.equal(result.text, 'Fatto.')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].name, expected)
    if (expectedArgs) assert.deepEqual(calls[0].args, expectedArgs)
    assert.match(messages.at(-1).content, /Esito verificato/)
  }
})

test('una domanda sull’eliminazione non forza pc_delete', async () => {
  const tools = [
    {
      name: 'pc_delete',
      description: 'Elimina',
      risk: 'sensitive',
      schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }
    }
  ]
  const calls = []
  const result = await api.cognitiveLoop(
    [{ role: 'user', content: 'Come elimino un file?' }],
    tools,
    new AbortController().signal,
    async (name, args) => {
      calls.push({ name, args })
      return { status: 'ok', result: { verified: true } }
    },
    async () => ({ text: 'Usa Esplora file.' })
  )
  assert.equal(result.text, 'Usa Esplora file.')
  assert.equal(calls.length, 0)
})
