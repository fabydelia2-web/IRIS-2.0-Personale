const test = require('node:test')
const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const Module = require('node:module')
const path = require('node:path')
function compile(file) {
  const o = esbuild.buildSync({
    entryPoints: [file],
    format: 'cjs',
    platform: 'node',
    bundle: true,
    write: false
  })
  const mod = new Module(path.resolve(file))
  mod._compile(o.outputFiles[0].text, path.resolve(file))
  return mod.exports
}
const { localIntent, execute, describe } = compile('src/renderer/src/services/Iris-voice-ai.ts')
const { getMacroSequence } = compile('src/renderer/src/code/macro-executor.ts')
const { agendaIntent, left } = compile('src/renderer/src/services/agenda.ts')
const { applyAgenda } = compile('src/main/logic/agenda.ts')
test('Promemoria in italiano, con orario relativo, assoluto e giorno esplicito', () => {
  const now = new Date(2026, 1, 16, 15, 12).getTime()
  assert.deepEqual(agendaIntent('Ricordami tra ventitré minuti di prendere i libri', now), [
    'reminder',
    { end: now + 23 * 60000, text: 'prendere i libri' }
  ])
  assert.equal(agendaIntent('Ricordami di studiare tra un minuto', now)[1].end, now + 60000)
  assert.equal(
    agendaIntent('Ricordami domani alle 8 di studiare', now)[1].end,
    new Date(2026, 1, 17, 8, 0).getTime()
  )
  assert.equal(
    agendaIntent('Ricordami di studiare alle 16:15', now)[1].end,
    new Date(2026, 1, 16, 16, 15).getTime()
  )
  assert.equal(
    agendaIntent('Ricordami alle otto e mezza di studiare', now)[1].end,
    new Date(2026, 1, 17, 8, 30).getTime()
  )
  assert.equal(agendaIntent('Ricordami oggi alle 08:00 di studiare', now)[0], 'alarm-error')
  assert.equal(agendaIntent('Ricordami alle 37:70 di uscire', now)[0], 'alarm-error')
  assert.equal(agendaIntent('Ricorda che preferisco il blu', now), null)
  assert.equal(left(now + 25 * 60000, now), '25:00')
})
test('Gli avvisi possono scadere, essere rimandati e poi rimossi', () => {
  const now = Date.now()
  const x = applyAgenda([], { op: 'add', end: now + 1000, text: 'Prova' }, now)
  const id = x[0].id
  const y = applyAgenda(x, { op: 'ack', ids: [id] }, now + 1000)
  assert.equal(y[0].notified, true)
  const z = applyAgenda(y, { op: 'snooze', id }, now + 1200)
  assert.equal(z[0].end, now + 301200)
  assert.equal(z[0].notified, false)
  assert.deepEqual(applyAgenda(z, { op: 'dismiss', id }), [])
  assert.throws(() => applyAgenda([], { op: 'add', end: now - 1 }, now))
})
test('Attivazione e frasi italiane', () => {
  assert.deepEqual(localIntent('Hey IRIS, che ore sono?'), ['clock'])
  assert.deepEqual(localIntent('Ehi Iris, apri la calcolatrice.'), ['app', 'calcolatrice'])
  assert.deepEqual(localIntent('Stato del PC'), ['stats'])
  assert.equal(localIntent('Puoi spiegarmi le equazioni?'), null)
})
test('Il testo delle note e dei ricordi conserva maiuscole e accenti', () => {
  assert.deepEqual(localIntent('Prendi una nota: È martedì!'), ['note', 'È martedì!'])
  assert.deepEqual(localIntent('Ricorda che Studio a Milano'), ['remember', 'Studio a Milano'])
})
test('Le ricerche usano il canale corretto', () => {
  for (const t of ['Cerca sul web Roma', 'Cerca nel web Roma', 'Cerca su Google Roma'])
    assert.deepEqual(localIntent(t), ['web', 'roma'])
  assert.equal(describe(localIntent('Meteo a Roma')), 'Richiedi a Open-Meteo il meteo di roma')
  assert.deepEqual(localIntent('Cerca file Foto'), ['files', 'foto'])
  assert.deepEqual(localIntent('Mappa di Milano'), ['map', 'milano'])
})
test('Ricerche file: dove ho, richiesta generica e caratteri jolly', () => {
  assert.deepEqual(localIntent('trova dove ho steam.exe'), ['files', 'steam.exe'])
  assert.deepEqual(localIntent('Trova un file casuale e dimmi il percorso'), ['files', '*'])
  assert.deepEqual(localIntent('trova un file a caso'), ['files', '*'])
  assert.deepEqual(localIntent('Cerca un file'), ['files', '*'])
  assert.deepEqual(localIntent('Cerca *.txt'), ['files', '*.txt'])
})
test('Timer vocali e limiti di durata', async () => {
  const alarms = [],
    hooks = { timer: (n) => alarms.push(n) }
  for (const phrase of [
    'Timer di cinque minuti',
    'Timer di 2 ore',
    'Timer di 3 secondi',
    'Timer di 28 ore',
    'Timer di zero minuti'
  ])
    await execute(localIntent(phrase), hooks)
  assert.deepEqual(alarms, [300, 7200, 3])
})
test('Vengono accettate soltanto le app previste', async () => {
  assert.equal(localIntent('Apri documento.exe'), null)
  await assert.rejects(execute(['app', 'sconosciuta'], {}), /App non riconosciuta/)
})
test('Una routine richiede il nome completo e visita ogni nodo una volta', async () => {
  const workflow = {
    name: 'Studio run',
    nodes: [
      { id: 'a', data: { tool: { name: 'WAIT' }, inputs: { milliseconds: 1 } } },
      { id: 'b', data: { tool: { name: 'timer' }, inputs: { seconds: 30 } } }
    ],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'a' }
    ]
  }
  global.window = { electron: { ipcRenderer: { invoke: async () => ({ workflows: [workflow] }) } } }
  assert.equal((await getMacroSequence('Studio')).success, false)
  assert.equal((await getMacroSequence('')).success, false)
  const result = await getMacroSequence('STUDIO RUN')
  assert.deepEqual(
    result.steps.map((x) => x.tool),
    ['WAIT', 'timer']
  )
  delete global.window
})
