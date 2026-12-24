const test = require('node:test'),
  assert = require('node:assert/strict')
const esbuild = require('esbuild')
const js = esbuild.buildSync({
  entryPoints: ['src/main/online.ts'],
  bundle: true,
  format: 'cjs',
  platform: 'node',
  external: ['electron'],
  write: false
}).outputFiles[0].text
const safeStorage = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (s) => Buffer.from('test-' + s),
  decryptStringAsync: async (b) => ({ result: b.toString().slice(5) })
}
function setup(fetch) {
  const mod = { exports: {} }
  new Function('module', 'require', 'fetch', js)(
    mod,
    (k) => {
      assert.equal(k, 'electron')
      return { safeStorage }
    },
    fetch
  )
  return mod.exports
}
test('Chiavi distinte, vincolate al servizio e alla porta, escluse dalla vista', async () => {
  const api = setup()
  const first = await api.updateConfig(api.defaults, {
    id: 'free',
    port: 31415,
    model: 'auto:fast',
    key: 'alfa'
  })
  const second = await api.updateConfig(first, { id: 'club', model: 'qwen/qwen3-32b', key: 'beta' })
  const pub = api.publicConfig(second)
  assert.equal(pub.free.hasKey, true)
  assert.equal(pub.club.hasKey, true)
  assert.ok(!JSON.stringify(pub).includes('encrypted'))
  await assert.rejects(api.updateConfig(first, { id: 'free', model: 'auto', port: 3001 }), /vecchia chiave/)
  const erased = await api.updateConfig(second, { id: 'club', forget: true })
  assert.equal(erased.active, 'local')
  assert.equal(erased.club.encrypted, '')
  assert.ok(erased.free.encrypted)
  assert.throws(() => api.endpoint('free', '3001/a'), /Porta/)
  assert.throws(() => api.endpoint('invalid', 8000))
  assert.throws(() => api.normalizeModel('non valido'))
})
test('Il locale e la voce predefinita non generano richieste API. Hack Club riceve solo testo esplicito', async () => {
  const requests = []
  const api = setup(async (url, req) => {
    requests.push([url, req])
    return Response.json({ model: 'qwen/qwen3-32b', choices: [{ message: { content: 'Risposta OK' } }] })
  })
  const chat = new api.OnlineChat({})
  assert.equal(await chat.reply('privato', false), null)
  chat.config = await api.updateConfig(chat.config, {
    id: 'club',
    model: 'qwen/qwen3-32b',
    key: 'fittizia'
  })
  assert.equal(await chat.reply('voce', true), null)
  assert.equal(requests.length, 0)
  for (let i = 0; i < 6; i++) await chat.reply('Domanda ' + i, false)
  const [url, req] = requests.at(-1)
  assert.equal(url, 'https://ai.hackclub.com/proxy/v1/chat/completions')
  assert.equal(req.headers.Authorization, 'Bearer fittizia')
  assert.equal(req.redirect, 'error')
  assert.equal(JSON.parse(req.body).messages.length, 8)
  assert.equal(JSON.parse(req.body).tools, undefined)
  assert.ok(!req.body.includes('privato'))
  chat.reset()
  assert.equal(chat.history.length, 0)
})
test('Chiave rifiutata, nessuna risposta del server mostrata e alternativa locale disattivabile', async () => {
  const api = setup(async () => Response.json({ error: 'dati da non mostrare' }, { status: 401 }))
  const chat = new api.OnlineChat({ ...api.defaults, active: 'free' })
  const r = await chat.reply('test', false)
  assert.match(r.fallback, /Chiave/)
  assert.ok(!r.fallback.includes('dati da non mostrare'))
  chat.config.fallback = false
  await assert.rejects(chat.reply('test', false), /Chiave/)
})
test('Se si interrompe la risposta online, non viene invocato il modello locale', async () => {
  const api = setup(
    async (_url, { signal }) =>
      new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(Error('stop'))))
  )
  const chat = new api.OnlineChat({ ...api.defaults, active: 'free' })
  const p = chat.reply('test', false)
  chat.cancel()
  assert.equal((await p).cancelled, true)
})

test('La chat online passa il registro tool al provider e restituisce una chiamata meteo strutturata', async () => {
  const tool = { name: 'weather', description: 'Meteo attuale', schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false } }
  let payload
  const api = setup(async (_url, req) => {
    payload = JSON.parse(req.body)
    return Response.json({ model: 'test-model', choices: [{ message: { tool_calls: [{ id: 'call-weather', type: 'function', function: { name: 'weather', arguments: '{"city":"Milano"}' } }] } }] })
  })
  const chat = new api.OnlineChat({ ...api.defaults, active: 'free', free: { model: 'test-model', port: 31415, encrypted: '' } })
  const result = await chat.reply('Che tempo fa a Milano?', false, [tool])
  assert.equal(payload.tools[0].function.name, 'weather')
  assert.match(payload.messages[0].content, /weather/)
  assert.deepEqual(result.toolCall, { id: 'call-weather', name: 'weather', args: { city: 'Milano' } })
})

test('Provider senza tool nativi usa il protocollo JSON strutturato del system prompt', async () => {
  const tool = { name: 'weather', description: 'Meteo', schema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } }
  const requests = []
  const api = setup(async (_url, req) => {
    const body = JSON.parse(req.body); requests.push(body)
    if (body.tools) return Response.json({ error: 'tools unsupported' }, { status: 400 })
    return Response.json({ model: 'legacy-model', choices: [{ message: { content: '{"iris_tool_call":{"name":"weather","arguments":{"city":"Roma"}}}' } }] })
  })
  const chat = new api.OnlineChat({ ...api.defaults, active: 'free', free: { model: 'legacy-model', port: 31415, encrypted: '' } })
  const result = await chat.reply('Meteo a Roma?', false, [tool])
  assert.equal(requests.length, 2)
  assert.equal(requests[1].tools, undefined)
  assert.match(requests[1].messages[0].content, /iris_tool_call/)
  assert.deepEqual(result.toolCall, { id: '', name: 'weather', args: { city: 'Roma' } })
})

test('Endpoint OpenAI-compatible configurabile: HTTPS remoto, chiave cifrata e localhost senza chiave', async () => {
  const calls = []
  const api = setup(async (url, init) => {
    calls.push({ url, init })
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'my-model' }] })
    return Response.json({ choices: [{ message: { content: 'Risposta personalizzata' } }] })
  })
  assert.throws(() => api.normalizeBaseUrl('http://example.com/v1'), /solo per server locali/)
  assert.throws(() => api.normalizeBaseUrl('http://127.0.0.1/v1?token=x'), /parametri/)
  let cfg = await api.updateConfig(api.defaults, { id: 'custom', baseUrl: 'http://127.0.0.1:1234/v1', model: 'my-model', voice: false })
  assert.equal(cfg.active, 'custom')
  assert.equal(cfg.custom.baseUrl, 'http://127.0.0.1:1234/v1')
  const response = await new api.OnlineChat(cfg).reply('ciao', false)
  assert.equal(response.text, 'Risposta personalizzata')
  assert.equal(calls.at(-1).url, 'http://127.0.0.1:1234/v1/chat/completions')
  cfg = await api.updateConfig(api.defaults, { id: 'custom', baseUrl: 'https://ai.example.test/v1', model: 'my-model', key: 'secret-key' })
  assert.ok(cfg.custom.encrypted)
  await assert.rejects(api.updateConfig(cfg, { id: 'custom', baseUrl: 'https://other.example.test/v1', model: 'my-model' }), /cambiare endpoint/)
  assert.ok(!JSON.stringify(api.publicConfig(cfg)).includes('secret-key'))
})
