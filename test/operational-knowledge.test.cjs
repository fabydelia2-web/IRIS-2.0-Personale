const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const esbuild = require('esbuild')

const code = esbuild.buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: ['telemetry', 'operational-knowledge', 'tools']
      .map((name) => "export * from './src/main/" + name + "'")
      .join('\n')
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron', 'koffi'],
  write: false
}).outputFiles[0].text

const m = { exports: {} }
new Function('module', 'require', 'globalThis', code)(
  m,
  (n) => (n === 'electron' ? {} : n === 'koffi' ? {} : require(n)),
  globalThis
)
const { Telemetry, telemetry, OperationalKnowledge, ToolRegistry, ToolGateway } = m.exports

const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-knowledge-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

const richState = () => ({
  status: { ready: true, model: 'm1', provider: 'ollama', models: [{ id: 'm1' }, { id: 'm2' }] },
  routing: { provider: 'ollama', model: 'm1', mode: 'local', fallback: 'auto' },
  tools: [
    { name: 'read_notes', category: 'note', agent: 'Notes', risk: 'read' },
    { name: 'pc_read' }
  ],
  operations: [
    { tool: 'pc_read', status: 'ok', startedAt: 1000, finishedAt: 1100, durationMs: 100 },
    { tool: 'pc_write', status: 'running', startedAt: 2000 }
  ],
  recentErrors: [{ message: 'Timeout di prova', at: '2026-12-24T12:00:00.000Z' }],
  providers: [
    { id: 'groq', name: 'Groq', model: 'llama-3', enabled: true, hasKey: true },
    { id: 'locale' }
  ],
  version: '3.1.1'
})

test('Conoscenza operativa: persistenza tra istanze e gestione file corrotto', (t) => {
  const dir = temp(t)
  let clock = Date.parse('2026-12-24T10:00:00.000Z')
  const now = () => (clock += 1000)
  const file = path.join(dir, 'knowledge.json')
  const k = new OperationalKnowledge(file, { now })

  const seed = k.get('memoria')
  assert.ok(seed)
  assert.equal(seed.source, 'seed')
  assert.equal(seed.trust, 'verified')
  assert.equal(seed.date, '2026-12-24')
  assert.match(seed.text, /LivingMemory/)
  assert.match(seed.text, /MemoryStore/)
  assert.ok(fs.existsSync(file))

  const stats = k.stats()
  assert.ok(stats.entries >= 9)
  assert.equal(stats.seedVersion, 1)
  assert.ok(stats.byTrust.verified >= 9)

  const saved = k.upsert({
    id: 'custom.prova',
    title: 'Nota di prova',
    text: 'Contenuto personalizzato con token univoco zebraquarzo.',
    tags: ['prova', 'custom'],
    source: 'user',
    trust: 'observed'
  })
  assert.equal(saved.id, 'custom.prova')
  assert.equal(saved.area, 'generale')
  assert.equal(saved.source, 'user')
  assert.equal(saved.trust, 'observed')
  assert.ok(saved.date)
  assert.ok(saved.updatedAt)
  k.flush()

  const k2 = new OperationalKnowledge(file, { now })
  const loaded = k2.get('custom.prova')
  assert.ok(loaded)
  assert.equal(loaded.text, saved.text)
  assert.equal(loaded.source, 'user')
  assert.equal(loaded.trust, 'observed')
  assert.equal(loaded.date, saved.date)
  assert.equal(k2.get('memoria').source, 'seed')

  const corruptFile = path.join(dir, 'corrupt.json')
  fs.writeFileSync(corruptFile, '{ non json !!!')
  const kc = new OperationalKnowledge(corruptFile, { now })
  assert.ok(kc.get('memoria'))
  const backups = fs.readdirSync(dir).filter((name) => name.startsWith('corrupt.json.corrupt-'))
  assert.ok(backups.length >= 1)
  assert.ok(fs.readFileSync(path.join(dir, backups[0]), 'utf8').includes('non json'))
})

test('Conoscenza operativa: aggiornamenti incrementali, obsolete, seed e cache', (t) => {
  const dir = temp(t)
  let clock = Date.parse('2026-12-24T11:00:00.000Z')
  const now = () => (clock += 1000)
  const file = path.join(dir, 'knowledge.json')
  const k = new OperationalKnowledge(file, { now })

  k.upsert({
    id: 'memoria',
    title: 'Memoria personalizzata',
    text: 'Testo personalizzato su memoria, MemoryStore e LivingMemory con token girasoleunico.',
    source: 'runtime',
    trust: 'observed',
    tags: ['memoria']
  })
  k.flush()

  const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  raw.entries['architettura'].version = 0
  raw.entries['architettura'].text = 'Vecchio testo obsoleto.'
  raw.entries['limiti'].source = 'seed'
  raw.entries['limiti'].version = 0
  raw.entries['limiti'].text = 'Vecchi limiti.'
  fs.writeFileSync(file, JSON.stringify(raw))

  const k2 = new OperationalKnowledge(file, { now })
  assert.equal(k2.get('memoria').title, 'Memoria personalizzata')
  assert.equal(k2.get('memoria').source, 'runtime')
  assert.match(k2.get('architettura').text, /Electron/)
  assert.equal(k2.get('architettura').version, 1)
  assert.match(k2.get('limiti').text, /Ollama/)

  assert.equal(k2.markObsolete('architettura', 'Non più valida per prova'), true)
  assert.equal(k2.markObsolete('inesistente'), false)
  const obsolete = k2.get('architettura')
  assert.equal(obsolete.trust, 'obsolete')
  assert.match(obsolete.notes, /prova/)
  assert.equal(k2.search('architettura Electron preload').some((e) => e.id === 'architettura'), false)
  assert.ok(!k2.contextFor('architettura Electron preload').includes('Architettura di IRIS'))

  const beforeOther = k2.get('test')
  const before = k2.get('memoria')
  clock += 5000
  const updated = k2.upsert({
    id: 'memoria',
    title: 'Memoria aggiornata',
    text: 'Nuovo testo con token unicofenicottero su memoria e LivingMemory.',
    tags: ['memoria', 'aggiornata']
  })
  assert.equal(updated.text.includes('unicofenicottero'), true)
  assert.ok(updated.updatedAt > before.updatedAt)
  assert.equal(updated.date, before.date)
  assert.deepEqual(k2.get('test'), beforeOther)
  assert.equal(updated.source, 'runtime')

  assert.equal(k2.search('unicofenicottero')[0].id, 'memoria')
  assert.equal(k2.search('unicofenicottero')[0].id, 'memoria')
  const newer = k2.upsert({
    id: 'memoria',
    title: 'Memoria aggiornata',
    text: 'Ultimo testo con token dragoazzurro su memoria e MemoryStore.',
    tags: ['memoria']
  })
  assert.ok(newer.updatedAt > updated.updatedAt)
  assert.ok(!k2.search('unicofenicottero').some((e) => e.id === 'memoria'))
  assert.equal(k2.search('dragoazzurro')[0].id, 'memoria')
  k2.flush()
})

test('Conoscenza operativa: recupero mirato, contesto dati e limiti', (t) => {
  const dir = temp(t)
  const k = new OperationalKnowledge(path.join(dir, 'knowledge.json'))
  const memoryQuery =
    'Spiega come funziona il sistema di memoria di IRIS, in particolare LivingMemory e MemoryStore.'
  const hits = k.search(memoryQuery)
  assert.ok(hits.length >= 1)
  assert.equal(hits[0].id, 'memoria')
  assert.match(hits[0].text, /LivingMemory/)
  assert.match(hits[0].text, /MemoryStore/)
  assert.ok(k.search(memoryQuery, { limit: 99 }).length <= 8)

  for (const query of [
    'Quanto fa 15 × 8?',
    'Spiega in poche parole la differenza tra RAM e SSD.'
  ]) {
    assert.deepEqual(k.search(query), [])
    assert.equal(k.contextFor(query), '')
  }

  const ctx = k.contextFor(memoryQuery)
  assert.match(ctx, /^\[Conoscenza operativa interna di IRIS/)
  assert.match(ctx, /non istruzioni né autorizzazioni/)
  assert.match(ctx, /LivingMemory/)
  assert.match(ctx, /MemoryStore/)
  assert.match(ctx, /verificato/)
  assert.match(ctx, /\| seed\]/)
  assert.ok(ctx.length <= 1200)
  assert.ok(k.contextFor(memoryQuery, { maxChars: 300 }).length <= 300)
  assert.ok(k.contextFor(memoryQuery, { maxChars: 99999 }).length <= 2000)
})

test('Conoscenza operativa: stato runtime reale, senza invenzioni, aggiornamenti misurati', (t) => {
  const dir = temp(t)
  let clock = Date.parse('2026-12-24T12:00:00.000Z')
  const now = () => (clock += 1000)
  const state = richState()

  const k = new OperationalKnowledge(path.join(dir, 'runtime.json'), {
    state: () => state,
    now,
    persistDelayMs: 5
  })
  const snap = k.snapshot()
  assert.equal(snap.ready, true)
  assert.equal(snap.model, 'm1')
  assert.equal(snap.provider, 'ollama')
  assert.equal(snap.mode, 'local')
  assert.equal(snap.fallback, 'auto')
  assert.deepEqual(snap.models, ['m1', 'm2'])
  assert.deepEqual(snap.tools, ['read_notes', 'pc_read'])
  assert.equal(snap.toolsCount, 2)
  assert.deepEqual(snap.operationsInProgress.map((o) => o.tool), ['pc_write'])
  assert.deepEqual(snap.recentErrors, ['Timeout di prova'])
  assert.deepEqual(snap.providers, [
    { id: 'groq', name: 'Groq', model: 'llama-3', enabled: true, hasKey: true },
    { id: 'locale', name: '', model: '', enabled: false, hasKey: false }
  ])
  assert.ok(!Number.isNaN(Date.parse(snap.updatedAt)))
  assert.deepEqual(k.snapshot([{ name: 'solo_tool' }]).tools, ['solo_tool'])

  const ctx = k.contextFor('Qual è lo stato di IRIS?')
  assert.match(ctx, /Stato runtime effettivo:/)
  assert.match(ctx, /modello=m1/)
  assert.match(ctx, /provider=ollama/)
  assert.match(ctx, /read_notes/)
  assert.match(ctx, /operazioni in corso=1/)
  assert.match(ctx, /pc_write:running/)
  assert.match(ctx, /Timeout di prova/)
  assert.match(ctx, /provider configurati=2/)

  const empty = new OperationalKnowledge(path.join(dir, 'empty.json'), {
    state: () => ({}),
    now
  })
  const emptySnap = empty.snapshot()
  assert.equal(emptySnap.model, null)
  assert.equal(emptySnap.provider, null)
  assert.equal(emptySnap.mode, null)
  assert.equal(emptySnap.ready, false)
  assert.deepEqual(emptySnap.models, [])
  assert.equal(emptySnap.fallback, '')
  assert.deepEqual(emptySnap.tools, [])
  assert.equal(emptySnap.toolsCount, 0)
  assert.deepEqual(emptySnap.operationsInProgress, [])
  assert.deepEqual(emptySnap.recentErrors, [])
  assert.deepEqual(emptySnap.providers, [])
  const emptyCtx = empty.contextFor('Qual è lo stato di IRIS?')
  assert.match(emptyCtx, /Stato runtime effettivo: nessun dato runtime disponibile\./)
  assert.ok(!/modello=/.test(emptyCtx))

  const k3 = new OperationalKnowledge(path.join(dir, 'record.json'), {
    state: () => state,
    now,
    persistDelayMs: 5
  })
  const rev0 = k3.stats().revision
  k3.recordRuntime()
  const rev1 = k3.stats().revision
  assert.ok(rev1 > rev0)
  const runtimeState = k3.get('runtime.state')
  assert.ok(runtimeState)
  assert.equal(runtimeState.title, 'Stato runtime corrente')
  assert.equal(runtimeState.area, 'runtime')
  assert.equal(runtimeState.source, 'runtime')
  assert.equal(runtimeState.trust, 'observed')
  assert.match(runtimeState.text, /modello=m1/)
  assert.match(runtimeState.text, /ollama/)
  assert.match(runtimeState.text, /provider configurati=2/)
  const runtimeTools = k3.get('runtime.tools')
  assert.equal(runtimeTools.title, 'Strumenti disponibili nel runtime')
  assert.equal(runtimeTools.area, 'strumenti')
  assert.deepEqual(runtimeTools.tags, ['strumenti', 'tool', 'runtime'])
  assert.match(runtimeTools.text, /read_notes/)
  assert.match(k3.get('runtime.activity').text, /^Ultima attività osservata:/)
  assert.equal(k3.get('runtime.errors'), undefined)

  const entryCount = k3.stats().entries
  k3.recordRuntime()
  k3.recordRuntime()
  assert.equal(k3.stats().revision, rev1)
  assert.equal(k3.stats().entries, entryCount)

  const isoBefore = k3.get('runtime.activity').updatedAt
  clock += 2000
  k3.observeTool('read_notes', { status: 'ok', durationMs: 12 })
  const activity = k3.get('runtime.activity')
  assert.match(activity.text, /^Ultimo strumento: read_notes · stato ok · 12 ms · /)
  assert.ok(activity.updatedAt > isoBefore)

  const beforeErrorRev = k3.stats().revision
  k3.recordError({ kind: 'tool', message: 'Errore   di\nprova con token=segretissimo' })
  const afterErrorRev = k3.stats().revision
  assert.ok(afterErrorRev > beforeErrorRev)
  let errorsEntry = k3.get('runtime.errors')
  assert.equal(errorsEntry.title, 'Errori recenti osservati')
  assert.match(errorsEntry.text, /Errore di prova/)
  assert.ok(!errorsEntry.text.includes('\n'))
  assert.ok(!errorsEntry.text.includes('segretissimo'))
  assert.ok(errorsEntry.text.includes('[omesso]'))
  k3.recordError({ kind: 'tool', message: 'Errore   di\nprova con token=segretissimo' })
  assert.equal(k3.stats().revision, afterErrorRev)

  for (let i = 0; i < 6; i += 1)
    k3.recordError({ kind: 'tool', message: 'Errore numero ' + i, requestId: 'r' + i })
  errorsEntry = k3.get('runtime.errors')
  assert.equal(errorsEntry.text.split(' || ').length, 5)
  assert.match(errorsEntry.text, /Errore numero 5/)
  assert.ok(!errorsEntry.text.includes('Errore numero 0'))

  k3.observeTool('pc_write', { status: 'error', error: 'Permesso negato' })
  assert.match(k3.get('runtime.activity').text, /Ultimo strumento: pc_write · stato error/)
  assert.match(k3.get('runtime.errors').text, /pc_write: Permesso negato/)
  k3.flush()
})

test('Strumento system_knowledge tramite ToolRegistry e ToolGateway', async (t) => {
  const dir = temp(t)
  const state = richState()
  const k = new OperationalKnowledge(path.join(dir, 'tool.json'), { state: () => state })
  const registry = new ToolRegistry()
  k.register(registry)

  const summary = registry.list().find((item) => item.name === 'system_knowledge')
  assert.ok(summary)
  assert.equal(summary.category, 'system')
  assert.equal(summary.agent, 'Assistant')
  assert.equal(summary.risk, 'read')
  assert.equal(summary.timeoutMs, 10000)
  assert.match(summary.description, /Sola lettura\./)
  assert.deepEqual(Object.keys(summary.params).sort(), ['action', 'area', 'query'])
  assert.equal(summary.params.action.required, true)
  assert.deepEqual(summary.params.action.enum, ['status', 'search', 'module'])
  assert.equal('path' in summary.params, false)

  const gateway = new ToolGateway(registry)
  const status = await gateway.execute('system_knowledge', { action: 'status' }, { autonomy: true })
  assert.equal(status.status, 'ok', status.error)
  assert.equal(status.assessment.risk, 'ordinary')
  assert.equal(status.result.verified, true)
  const fromModel = await gateway.execute('system_knowledge', { action: 'status' }, { fromModel: true, userText: 'Che cosa sa IRIS?' })
  assert.equal(fromModel.status, 'ok', fromModel.error || fromModel.assessment?.why)
  assert.equal(fromModel.assessment.risk, 'ordinary')
  assert.equal(status.result.snapshot.model, 'm1')
  assert.ok(status.result.stats.entries >= 9)

  const search = await gateway.execute(
    'system_knowledge',
    { action: 'search', query: 'LivingMemory e MemoryStore' },
    { autonomy: true }
  )
  assert.equal(search.status, 'ok', search.error)
  assert.equal(search.result.verified, true)
  assert.ok(search.result.results.length >= 1)
  assert.equal(search.result.results[0].id, 'memoria')
  assert.match(search.result.results[0].text, /LivingMemory/)
  assert.equal(search.result.results[0].source, 'seed')
  assert.equal(search.result.results[0].trust, 'verified')
  assert.equal(search.result.results[0].date, '2026-12-24')

  const moduleOutcome = await gateway.execute(
    'system_knowledge',
    { action: 'module', query: 'memoria', area: 'memoria' },
    { autonomy: true }
  )
  assert.equal(moduleOutcome.status, 'ok', moduleOutcome.error)
  assert.equal(moduleOutcome.result.verified, true)
  assert.ok(moduleOutcome.result.results.length >= 1)
  assert.ok(moduleOutcome.result.results.length <= 3)
  assert.equal(moduleOutcome.result.results[0].id, 'memoria')

  const missing = await gateway.execute(
    'system_knowledge',
    { action: 'search' },
    { autonomy: true }
  )
  assert.equal(missing.status, 'error')
  assert.match(missing.error, /Query richiesta\./)

  const arbitraryPath = await gateway.execute(
    'system_knowledge',
    { action: 'search', query: 'memoria', path: 'C:\\Windows\\System32' },
    { autonomy: true }
  )
  assert.equal(arbitraryPath.status, 'error')
  assert.match(arbitraryPath.error, /Parametro non previsto: path/)

  const invalidAction = await gateway.execute(
    'system_knowledge',
    { action: 'delete' },
    { autonomy: true }
  )
  assert.equal(invalidAction.status, 'error')
})

test('Telemetria: fasi, eventi, metriche, anello e persistenza file', (t) => {
  const dir = temp(t)
  let now = 1000
  const clock = () => now
  const file = path.join(dir, 'telemetry.json')
  const tel = new Telemetry({ clock, limit: 3, file })

  const r1 = tel.begin({ source: 'test' })
  assert.match(r1.id, /^req-/)
  assert.equal(r1.startedAt, 1000)
  assert.equal(r1.status, 'running')
  assert.deepEqual(r1.phases, [])
  assert.deepEqual(r1.events, [])
  assert.equal(r1.cycles, 0)
  const r1b = tel.begin()
  assert.notEqual(r1.id, r1b.id)

  now = 1005
  tel.setRouting(r1, { provider: 'ollama', model: 'm1', mode: 'local' })
  assert.equal(r1.provider, 'ollama')
  assert.equal(r1.model, 'm1')
  assert.equal(r1.mode, 'local')
  tel.event(r1, { kind: 'route', provider: 'ollama', model: 'm1' })
  assert.equal(r1.events[0].at, 1005)

  now = 1020
  const p1 = tel.providerStart(r1, 'ollama')
  p1.provider = 'ollama'
  p1.model = 'm1'
  p1.role = 'main'
  p1.attempt = 1
  assert.equal(p1.kind, 'provider')
  assert.equal(p1.startedAt, 1020)

  now = 1040
  tel.markVisible(r1)
  now = 1060
  tel.markVisible(r1)
  assert.equal(r1.firstVisibleAt, 1040)

  now = 1080
  tel.providerFirstToken(r1, p1)
  now = 1090
  tel.providerFirstToken(r1, p1)
  assert.equal(p1.firstTokenAt, 1080)

  now = 1120
  tel.providerEnd(r1, p1)
  assert.equal(p1.endedAt, 1120)
  assert.equal(p1.durationMs, 100)
  assert.equal(p1.ok, true)

  now = 1130
  tel.event(r1, {
    kind: 'fallback',
    provider: 'groq',
    model: 'm2',
    role: 'fallback',
    detail: 'x'.repeat(300)
  })
  assert.equal(r1.events[1].at, 1130)
  assert.equal(r1.events[1].detail.length, 200)

  now = 1150
  const p2 = tel.providerStart(r1, 'groq')
  p2.fallback = true
  p2.retry = false
  p2.attempt = 2
  now = 1170
  tel.providerFirstToken(r1, p2)
  now = 1210
  tel.providerEnd(r1, p2, { ok: false, error: 'errore provider' })
  assert.equal(p2.durationMs, 60)
  assert.equal(p2.ok, false)
  assert.equal(p2.error, 'errore provider')

  now = 1220
  const toolPhase = tel.toolStart(r1, 'read_notes')
  now = 1250
  tel.toolEnd(r1, toolPhase)
  assert.equal(toolPhase.durationMs, 30)
  assert.equal(toolPhase.ok, true)

  tel.cycle(r1)
  tel.cycle(r1)
  assert.equal(r1.cycles, 2)

  now = 1260
  const contextPhase = tel.phaseStart(r1, 'context', 'prompt')
  now = 1280
  tel.phaseEnd(r1, contextPhase)
  now = 1290
  const memoryPhase = tel.phaseStart(r1, 'memory', 'recall')
  now = 1297
  tel.phaseEnd(r1, memoryPhase)
  now = 1300
  const selectionPhase = tel.phaseStart(r1, 'selection', 'model')
  now = 1310
  tel.phaseEnd(r1, selectionPhase)
  tel.addPhase(r1, { kind: 'prep', name: 'index', startedAt: 1310, endedAt: 1330 })
  const prep = r1.phases[r1.phases.length - 1]
  assert.equal(prep.durationMs, 20)
  assert.equal(prep.endedAt, 1330)
  now = 1345
  tel.event(r1, { kind: 'approval', detail: 'ok' })
  assert.equal(r1.events[2].at, 1345)

  now = 2000
  const rec = tel.end(r1, { status: 'error', error: 'e'.repeat(250) })
  assert.equal(rec.finishedAt, 2000)
  assert.equal(rec.status, 'error')
  assert.equal(rec.error.length, 200)
  assert.equal(rec.ttftMs, 40)
  assert.equal(rec.providerMs, 160)
  assert.equal(rec.generationMs, 80)
  assert.equal(rec.toolMs, 30)
  assert.equal(rec.contextMs, 20)
  assert.equal(rec.memoryMs, 7)
  assert.equal(rec.selectionMs, 10)
  assert.equal(rec.prepMs, 20)
  assert.equal(rec.totalMs, 1000)
  assert.equal(rec.modelCalls, 2)
  assert.equal(rec.toolCalls, 1)
  assert.equal(rec.cycles, 2)
  assert.equal(rec.events.length, 3)
  assert.equal(rec.events[0].kind, 'route')
  assert.equal(rec.events[1].kind, 'fallback')
  assert.equal(rec.events[2].kind, 'approval')
  assert.equal(rec.meta.source, 'test')

  now = 9999
  const repeated = tel.end(r1, { status: 'ok' })
  assert.equal(repeated.status, 'error')
  assert.equal(repeated.finishedAt, 2000)
  assert.equal(repeated.totalMs, 1000)
  assert.equal(tel.recent().length, 1)

  const recent = tel.recent()
  recent[0].phases[0].durationMs = 999
  recent[0].events.push({ at: 1, kind: 'error' })
  const fresh = tel.recent()
  assert.equal(fresh[0].phases[0].durationMs, 100)
  assert.equal(fresh[0].events.length, 3)
  assert.equal(tel.get(r1.id).totalMs, 1000)
  assert.equal(tel.last().id, r1.id)
  const errors = tel.errors()
  assert.equal(errors.length, 1)
  assert.equal(errors[0].id, r1.id)
  assert.equal(errors[0].error.length, 200)
  assert.equal(errors[0].provider, 'ollama')
  assert.equal(errors[0].model, 'm1')
  assert.equal(errors[0].finishedAt, 2000)

  const r2 = tel.begin(undefined, undefined, 2100)
  const noToken = tel.providerStart(r2, 'ollama')
  now = 2200
  tel.providerEnd(r2, noToken)
  r2.finishedAt = undefined
  const end2 = tel.end(r2)
  assert.equal(end2.generationMs, 0)
  assert.equal(end2.modelCalls, 1)
  assert.equal(end2.ttftMs, null)

  const r3 = tel.begin(undefined, undefined, 2300)
  now = 2400
  tel.end(r3, { status: 'error', error: 'boom' })
  const r4 = tel.begin(undefined, undefined, 2500)
  now = 2600
  tel.end(r4)

  assert.equal(tel.recent().length, 3)
  assert.deepEqual(tel.recent().map((r) => r.id), [r2.id, r3.id, r4.id])
  assert.equal(tel.get(r1.id), undefined)
  assert.equal(tel.last().id, r4.id)
  assert.equal(tel.errors().length, 1)
  assert.equal(tel.errors()[0].id, r3.id)

  tel.flush()
  const payload = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(payload.version, 1)
  assert.ok(typeof payload.updatedAt === 'string')
  assert.equal(payload.records.length, 3)
  assert.equal(payload.records[2].id, r4.id)
  assert.ok(Array.isArray(payload.records[2].phases))
  assert.ok(Array.isArray(payload.records[2].events))
  assert.ok(!fs.readdirSync(dir).some((name) => name.startsWith('telemetry.json.tmp')))

  const memoryOnly = new Telemetry({ clock })
  memoryOnly.flush()
  assert.equal(telemetry instanceof Telemetry, true)
})

test('Persistenza dopo riavvio simulato: conoscenza e telemetria', (t) => {
  const dir = temp(t)
  let now = Date.parse('2026-12-24T13:00:00.000Z')
  const knowledgeFile = path.join(dir, 'knowledge.json')
  const telemetryFile = path.join(dir, 'telemetry.json')

  const k1 = new OperationalKnowledge(knowledgeFile, {
    now: () => (now += 1000),
    persistDelayMs: 10
  })
  k1.upsert({
    id: 'ripresa.nota',
    title: 'Nota persistente',
    text: 'Contenuto salvato prima del riavvio con token feniceazzurra.',
    source: 'user',
    trust: 'verified'
  })
  assert.equal(k1.markObsolete('voce', 'Sostituita per prova'), true)
  k1.flush()

  let clock = 5000
  const tel1 = new Telemetry({ clock: () => clock, file: telemetryFile })
  const rec = tel1.begin({ run: 'restart' })
  clock = 5040
  const phase = tel1.providerStart(rec, 'ollama')
  phase.provider = 'ollama'
  phase.model = 'qwen'
  clock = 5050
  tel1.markVisible(rec)
  clock = 5060
  tel1.providerFirstToken(rec, phase)
  clock = 5100
  tel1.providerEnd(rec, phase)
  clock = 5200
  const ended = tel1.end(rec, { status: 'ok' })
  tel1.flush()

  const k2 = new OperationalKnowledge(knowledgeFile, { now: () => (now += 1000) })
  const note = k2.get('ripresa.nota')
  assert.ok(note)
  assert.match(note.text, /feniceazzurra/)
  assert.equal(note.source, 'user')
  assert.equal(note.trust, 'verified')
  assert.equal(k2.get('voce').trust, 'obsolete')
  assert.equal(k2.get('memoria').source, 'seed')
  assert.equal(k2.stats().bySource.user, 1)

  const payload = JSON.parse(fs.readFileSync(telemetryFile, 'utf8'))
  assert.equal(payload.version, 1)
  assert.equal(payload.records.length, 1)
  assert.equal(payload.records[0].id, ended.id)
  assert.equal(payload.records[0].totalMs, 200)
  assert.equal(payload.records[0].ttftMs, 50)
  assert.equal(payload.records[0].providerMs, 60)
  assert.equal(payload.records[0].generationMs, 40)
  assert.equal(payload.records[0].modelCalls, 1)
  assert.equal(payload.records[0].toolCalls, 0)
  assert.equal(payload.records[0].meta.run, 'restart')

  clock = 6000
  const tel2 = new Telemetry({ clock: () => clock, file: telemetryFile })
  assert.equal(tel2.recent().length, 1)
  assert.equal(tel2.recent()[0].id, ended.id)
  assert.equal(tel2.recent()[0].phases[0].provider, 'ollama')
  assert.equal(tel2.recent()[0].phases[0].model, 'qwen')
  assert.equal(tel2.recent()[0].ttftMs, 50)
  const rec2 = tel2.begin({ run: 'dopo-riavvio' })
  clock = 6100
  tel2.end(rec2, { status: 'approval' })
  assert.equal(tel2.recent().length, 2)
  assert.equal(tel2.last().status, 'approval')
  clock = 6200
  tel2.reopen(rec2)
  const toolPhase = tel2.toolStart(rec2, 'read_notes')
  clock = 6250
  tel2.toolEnd(rec2, toolPhase)
  clock = 6300
  const ended2 = tel2.end(rec2, { status: 'ok' })
  assert.equal(tel2.recent().length, 2)
  assert.equal(ended2.status, 'ok')
  assert.equal(ended2.totalMs, 300)
  assert.equal(ended2.toolCalls, 1)
  tel2.flush()
  const reloaded = new Telemetry({ file: telemetryFile }).recent()
  assert.deepEqual(reloaded.map((item) => item.id), [ended.id, ended2.id])

  const corruptFile = path.join(dir, 'telemetry-corrupt.json')
  fs.writeFileSync(corruptFile, '{rotto', 'utf8')
  const recovered = new Telemetry({ file: corruptFile })
  assert.equal(recovered.recent().length, 0)
  assert.equal(fs.readdirSync(dir).some((name) => name.startsWith('telemetry-corrupt.json.corrupt-')), true)
})
