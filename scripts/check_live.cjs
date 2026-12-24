// Explicit live checks, separate from the offline Node suite. No personal data in the fixtures.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { buildSync } = require('esbuild')
const { randomUUID } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const Module = require('node:module')
const load = (file) => {
  const mod = new Module(path.resolve(file))
  mod._compile(
    buildSync({
      entryPoints: [file],
      platform: 'node',
      bundle: true,
      format: 'cjs',
      write: false,
      external: ['electron', 'koffi', 'vosk-koffi', 'unpdf']
    }).outputFiles[0].text,
    path.resolve(file)
  )
  return mod.exports
}
const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
const { registerPcTools } = load('src/main/pc-tools.ts')
const { registerWeather } = load('src/main/weather.ts')
const { registerWebTools } = load('src/main/web-tools.ts')
const model = load('src/main/model.ts')
const registry = new ToolRegistry()
registerPcTools(registry)
registerWeather(registry)
registerWebTools(registry)
const gateway = new ToolGateway(registry)
const memory = () =>
  execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits'], {
    windowsHide: true,
    encoding: 'utf8'
  }).trim()

async function check() {
  const target = 'iris-' + randomUUID() + '.txt'
  const file = path.resolve('qa', target)
  fs.mkdirSync('qa', { recursive: true })
  fs.writeFileSync(file, 'IRIS', { flag: 'wx' })
  try {
    const r = await gateway.execute('pc_search', { query: target, maxResults: 1 })
    assert.equal(r.status, 'ok', r.error)
    assert.equal(r.result.base, 'C:\\')
    assert.deepEqual(r.result.results, [file])
    console.log('Ricerca C: OK, elementi esaminati', r.result.examined)
  } finally {
    fs.unlinkSync(file)
  }
  const w = await gateway.execute('weather', {})
  assert.equal(w.status, 'ok', w.error)
  assert.match(w.result, /San Giovanni Rotondo.*°C.*Open-Meteo/)
  console.log(w.result)
  const web = await gateway.execute(
    'web_lookup',
    { query: 'astronomia', maxResults: 3 },
    { fromModel: true, userText: 'Cerca sul web astronomia' }
  )
  assert.equal(web.status, 'ok', web.error || web.assessment?.why)
  assert.ok(web.result.count >= 1 && web.result.results.every((x) => /^https?:\/\//.test(x.url)))
  assert.ok(web.result.results.every((x) => x.title && x.url))
  console.log('Ricerca web reale OK:', web.result.count, 'risultati;', web.result.results[0].url)
  const state = await model.begin()
  assert.ok(state.ready, state.reason)
  console.log('Modello', state.model, 'VRAM iniziale MiB', memory())
  const resident = async () =>
    (await (await fetch(state.models.find((m) => m.id === state.model).baseUrl + '/api/ps')).json()).models
  const calls = []
  model.configureModels({}, 'auto', false)
  const reply = await model.runModel(
    {
      text: 'Usa il tool per sapere il meteo attuale a San Giovanni Rotondo.',
      context: [],
      profile: '',
      availableTools: registry.list()
    },
    () => {},
    async (name, args, signal) => {
      assert.equal(name, 'weather')
      calls.push(name)
      return gateway.execute(name, args, { signal, fromModel: true, userText: 'Meteo a San Giovanni Rotondo' })
    }
  )
  console.log('Risposta', reply.text?.slice(0, 240), 'chiamate', calls)
  assert.deepEqual(calls, ['weather'])
  assert.match(reply.text, /San Giovanni Rotondo/i)
  assert.match(reply.text, /°C|gradi/i)
  console.log('VRAM in Auto MiB', memory(), 'modelli residenti', (await resident()).length)
  model.configureModels({}, 'eco', false)
  await model.releaseIdle()
  for (let n = 0; n < 40 && (await resident()).length; n++) await new Promise((r) => setTimeout(r, 500))
  assert.equal((await resident()).length, 0)
  console.log('VRAM in Eco MiB', memory(), 'modelli residenti 0')
  model.configureModels({}, 'high', false)
  const analysis = await model.runModel(
    {
      text: 'Descrivi il simbolo e il colore predominante di questa icona in una frase.',
      attachment: true,
      images: [fs.readFileSync('assets/iris.png').toString('base64')],
      context: [],
      profile: ''
    },
    () => {},
    () => {
      throw Error('Strumento non consentito in analisi visiva')
    }
  )
  assert.ok(analysis.text?.length > 5 && !analysis.cancelled)
  assert.ok((await resident()).length > 0)
  console.log('VLM locale', analysis.text.slice(0, 200))
  console.log('VRAM in Prestazioni MiB', memory())
  model.configureModels({}, 'high', true)
  await model.releaseIdle()
  for (let n = 0; n < 40 && (await resident()).length; n++) await new Promise((r) => setTimeout(r, 500))
  assert.equal((await resident()).length, 0)
  console.log('VRAM dopo rilascio sotto pressione MiB', memory())
  console.log('ALL PASSED')
}
check()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => model.closeModel())
