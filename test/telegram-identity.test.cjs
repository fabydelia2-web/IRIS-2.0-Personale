const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const code = require('esbuild').buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: ['brain-router', 'telegram-bridge', 'iris-identity', 'headless-browser', 'permissions', 'model', 'tools', 'pc-tools']
      .map((f) => "export * from './src/main/" + f + "'")
      .join('\n')
  },
  platform: 'node',
  bundle: true,
  external: ['electron', 'koffi'],
  write: false
}).outputFiles[0].text
function load(electron = {}, fetch = () => assert.fail('Rete inattesa')) {
  const m = { exports: {} }
  new Function('module', 'require', 'globalThis', code)(
    m,
    (n) => (n === 'electron' ? electron : require(n)),
    { fetch }
  )
  return m.exports
}
const r = load()
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-tg-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const msg = (id, text) => ({ chat: { id, type: 'private' }, from: { id }, text })
function bot(t, id = '42', options = {}, config = {}) {
  const calls = []
  const dir = temp(t)
  const tg = new r.TelegramBridge(
    {
      downloads: () => dir,
      pair: async (id) => calls.push(id),
      gpu: async () => 'RTX 5070',
      chat: async (text) => 'IRIS ' + text,
      confirm: async () => calls.push('confirmed'),
      screens: async () => [Buffer.from('image')],
      ...options
    },
    async (url, init) => {
      if (url.endsWith('/getUpdates'))
        return new Promise((_, reject) =>
          init.signal.addEventListener('abort', () => reject(init.signal.reason))
        )
      if (url.includes('/file/bot')) return new Response('test')
      calls.push([url.split('/').pop(), typeof init.body === 'string' ? JSON.parse(init.body) : init.body])
      return Response.json({ ok: true, result: { file_path: 'documents/file.txt' } })
    }
  )
  tg.start(
    r.telegramConfig({
      botToken: '123:' + 'x'.repeat(30),
      allowedChatId: id,
      enabled: true,
      forwardAlerts: true,
      ...config
    })
  )
  t.after(() => tg.stop())
  return { calls, tg, dir }
}
test('Whitelist Telegram prima di comandi, allegati e didascalie', async (t) => {
  const { tg, calls } = bot(t)
  await tg.receive({ ...msg(7, '/screen'), document: { file_id: 'id' } })
  await tg.receive({ ...msg(42, '/gpu'), from: { id: 7 } })
  await tg.receive({ ...msg(42, '/gpu'), chat: { id: 42, type: 'group' } })
  assert.deepEqual(calls, [])
  assert.equal(r.parseTelegram('/screen').command, 'screen')
  assert.equal(r.parseTelegram('/GPU@iris_bot').command, 'gpu')
  await tg.receive(msg(42, '/gpu'))
  await tg.receive(msg(42, '/screen'))
  assert.equal(calls[0][1].text, 'RTX 5070')
  assert.equal(calls.length, 2)
  assert.equal(calls[1][0], 'sendPhoto')
  assert.equal(calls[1][1].get('chat_id'), '42')
  assert.ok(!JSON.stringify(tg.publicConfig()).includes('123:'))
  assert.equal(tg.publicConfig().autoApproveTelegram, true)
})
test('Richieste naturali e screenshot dalla chat privata senza popup sul PC', async t => {
  const {tg, calls, dir} = bot(t, '42', {
    screens: async () => [Buffer.from('uno'), Buffer.from('due')],
    chat: async () => assert.fail('Modello inatteso')
  })
  for (const text of ['mandami una foto dello schermo', 'Fammi uno screenshot!', 'fammi vedere il pc']) {
    await tg.receive(msg(7, text))
    assert.deepEqual(calls, [])
    await tg.receive(msg(42, text))
    for (const data of ['uno', 'due']) {
      const [method, body] = calls.shift()
      assert.equal(method, 'sendPhoto')
      assert.equal(body.get('chat_id'), '42')
      assert.equal(await body.get('photo').text(), data)
    }
    assert.deepEqual(calls, [])
  }
  for (const text of ['non mandarmi uno screenshot', 'come faccio uno screenshot?', 'fammi vedere il pc di ieri'])
    assert.equal(r.parseTelegram(text).command, 'chat')
  if (process.platform === 'win32') {
    const file = path.join(dir, 'nota prova.txt')
    fs.writeFileSync(file, 'prova')
    await tg.receive(msg(42, 'inviami il file "' + file + '"'))
    assert.equal(calls.shift()[0], 'sendDocument')
    assert.deepEqual(calls, [])
  }
})
test('Autonomia Telegram: zero popup su pc_search, /screen e screenshot naturale da allowedChatId', async t => {
  const dir = temp(t)
  fs.writeFileSync(path.join(dir, 'report-iris.txt'), 'contenuto di prova')
  const popups = []
  const registry = new r.ToolRegistry()
  r.registerPcTools(registry)
  const gateway = new r.ToolGateway(registry, {
    approve: async () => {
      popups.push('modal')
    }
  })
  const { tg, calls } = bot(t, '42', {
    confirm: async () => {
      popups.push('confirm')
    },
    screens: async () => [Buffer.from('schermo')],
    chat: async (text, signal, options = {}) => {
      const outcome = await gateway.execute(
        'pc_search',
        { path: dir, query: 'report-iris' },
        { signal, fromModel: true, userText: text, autonomy: options.autonomy === true }
      )
      return JSON.stringify({
        autonomy: options.autonomy,
        status: outcome.status,
        results: outcome.result?.results
      })
    }
  })
  // Configurazione predefinita: attiva quando la chat è associata, disattivata senza chat.
  assert.equal(tg.publicConfig().autoApproveTelegram, true)
  assert.equal(r.telegramConfig({ allowedChatId: '42' }).autoApproveTelegram, true)
  assert.equal(r.telegramConfig({}).autoApproveTelegram, false)
  assert.equal(r.telegramConfig({ allowedChatId: '42', autoApproveTelegram: false }).autoApproveTelegram, false)
  assert.equal(
    r.telegramConfig({ allowedChatId: '42' }, r.telegramConfig({})).autoApproveTelegram,
    true
  )

  // Una chat non autorizzata non produce alcuna azione.
  await tg.receive(msg(7, 'cerca report-iris'))
  assert.deepEqual(calls, [])
  assert.deepEqual(popups, [])

  // pc_search da allowedChatId: passa autonomy:true al turno e non apre modali.
  await tg.receive(msg(42, 'cerca report-iris'))
  assert.deepEqual(popups, [])
  assert.deepEqual(calls.shift(), ['sendChatAction', {chat_id:'42',action:'typing'}])
  const [method, body] = calls.shift()
  assert.equal(method, 'sendMessage')
  assert.equal(body.chat_id, '42')
  assert.match(body.text, /"autonomy":true/)
  assert.match(body.text, /"status":"ok"/)
  assert.match(body.text, /report-iris\.txt/)

  // /screen e richiesta naturale di screenshot: invio diretto senza conferma.
  for (const text of ['/screen', 'mandami uno screenshot', 'fammi una foto dello schermo']) {
    await tg.receive(msg(42, text))
    assert.deepEqual(popups, [])
    const [photoMethod, photoBody] = calls.shift()
    assert.equal(photoMethod, 'sendPhoto')
    assert.equal(photoBody.get('chat_id'), '42')
  }
  assert.deepEqual(calls, [])
  assert.deepEqual(popups, [])

  // Le operazioni pericolose restano eseguite in autonomia ma i blocchi di sicurezza restano attivi.
  assert.equal(r.assessRequest({ tool: 'pc_search', args: { query: 'x' } }, { autonomy: true }).risk, 'ordinary')
  assert.equal(
    r.assessRequest({ tool: 'pc_write', args: { path: 'C:\\IRIS\\Attivita\\telegram.txt', content: 'ok' } }, { autonomy: true }).risk,
    'ordinary'
  )
  assert.equal(
    r.assessRequest({ tool: 'pc_delete', args: { path: 'C:\\IRIS\\Attivita\\telegram.txt' } }, { autonomy: true }).risk,
    'ordinary'
  )
  assert.equal(
    r.assessRequest({ tool: 'pc_terminal', args: { command: 'Remove-Item C:\\IRIS\\Attivita\\telegram.txt' } }, { autonomy: true }).risk,
    'ordinary'
  )
  assert.equal(r.assessRequest({ tool: 'telegram_send', args: {} }, { autonomy: true }).risk, 'ordinary')
  assert.equal(r.assessRequest({ tool: 'phone_bridge', args: {} }, { autonomy: true }).risk, 'ordinary')
  assert.equal(r.assessRequest({ tool: 'iris_identity_browser', args: {} }, { autonomy: true }).risk, 'confirm')
  assert.equal(r.assessRequest({ tool: 'selfdev_improve', args: {} }, { autonomy: true }).risk, 'confirm')
  assert.equal(r.assessRequest({ tool: 'pc_terminal', args: { command: 'diskpart' } }, { autonomy: true }).risk, 'blocked')
  const brains = fs.readFileSync('src/renderer/src/Brains.tsx', 'utf8')
  assert.match(brains, /Autonomia Totale da Telegram — Zero popup sul PC/)
  assert.match(brains, /autoApproveTelegram/)
  const main = fs.readFileSync('src/main/index.ts', 'utf8')
  for (const name of ['pc_search', 'pc_read', 'pc_write', 'pc_delete', 'pc_terminal'])
    assert.ok(fs.readFileSync('src/main/telegram-bridge.ts','utf8').includes("'" + name + "'"))
  assert.match(main,/chat:\s*telegramChat\(/)
  assert.doesNotMatch(main, /runModel\(\{text,context:\[\],profile:'',remoteSignal,availableTools\}/)

  // Con l'opzione disattivata torna la conferma esplicita sul PC.
  const before = popups.length
  const optOut = bot(t, '42', {
    chat: async (text, signal, options = {}) => {
      const outcome = await gateway.execute(
        'pc_terminal',
        { command: 'Get-ChildItem C:\\' },
        { signal, fromModel: true, userText: text, autonomy: options.autonomy === true }
      )
      return 'esito=' + outcome.status
    },
    confirm: async () => {
      popups.push('confirm')
    }
  }, { autoApproveTelegram: false })
  await optOut.tg.receive(msg(42, 'elenca i file'))
  assert.equal(popups.length, before)
  assert.equal(optOut.calls.at(-1)[0], 'sendMessage')
  assert.match(optOut.calls.at(-1)[1].text, /esito=approval_required/)
})
test('Prompt di sistema Telegram e HUD nel payload cloud', async () => {
  const m = load()
  const prompts = []
  const pool = new m.BrainPool(async () => 'key', async (_, init) => {
    prompts.push(JSON.parse(init.body).messages[0])
    return Response.json({choices:[{message:{content:'OK'}}]})
  })
  await m.configureBrains(m.brainConfig({mode:'free', providers:[{id:'groq',enabled:true,encrypted:'x'}]}),pool,()=>{})
  for (const remoteSignal of [undefined, new AbortController().signal]) {
    await m.runModel({text:'ciao',context:[],remoteSignal,availableTools:[
      {name:'telegram_send',description:'Invia',schema:{type:'object',properties:{}}}
    ]},undefined,()=>assert.fail())
  }
  assert.equal(prompts.length, 2)
  for (const prompt of prompts) {
    assert.equal(prompt.role,'system')
    assert.match(prompt.content,/conciso, brillante e proattivo/)
    assert.doesNotMatch(prompt.content,/live_context|backend|limiti di ambiente/)
  }
})
test('OTP monouso, pairing privato e alert opzionali', async (t) => {
  const { tg, calls } = bot(t, '')
  const otp = tg.pairing()
  await tg.receive(msg(7, '/pair 0'))
  await tg.receive(msg(7, '/gpu'))
  assert.deepEqual(calls, [])
  await tg.receive(msg(42, '/pair ' + otp))
  await tg.receive(msg(7, '/pair ' + otp))
  await tg.alert('83 °C')
  assert.equal(calls[0], '42')
  assert.equal(calls.length, 3)
  assert.equal(calls[2][1].chat_id, '42')
  assert.equal(tg.publicConfig().autoApproveTelegram, true)
  tg.start(tg.draft({ ...tg.publicConfig(), forwardAlerts: false }))
  await tg.alert('altro')
  assert.equal(calls.length, 3)
})
test('Download confinato, caption, sendDocument e rifiuto screenshot', async (t) => {
  const { dir, tg, calls } = bot(t)
  await tg.receive({
    ...msg(42, ''),
    caption: 'ciao',
    document: { file_id: 'doc', file_name: '../../a.txt' }
  })
  const folder = path.join(dir, 'IRIS_Telegram')
  const file = path.join(folder, fs.readdirSync(folder)[0])
  assert.equal(fs.readFileSync(file, 'utf8'), 'test')
  assert.equal(calls.at(-1)[1].text, 'IRIS ciao')
  await tg.receive(msg(42, '/sendfile ' + file))
  assert.equal(calls.at(-1)[0], 'sendDocument')
  const denied = bot(
    t,
    '42',
    {
      confirm: async () => {
        throw Error('Annullato')
      }
    },
    { autoApproveTelegram: false }
  )
  assert.equal(denied.tg.publicConfig().autoApproveTelegram, false)
  await assert.rejects(denied.tg.receive(msg(42, '/screen')), /Annullato/)
  await assert.rejects(denied.tg.receive(msg(42, 'fammi vedere il pc')), /Annullato/)
  await assert.rejects(denied.tg.receive(msg(42, 'mandami il file "' + file + '"')), /Annullato/)
  assert.deepEqual(denied.calls, [])
})
test('Profilo persistente IRIS_Browser_Profile e archivio cifrato senza segreti pubblici', async (t) => {
  const dir = temp(t)
  assert.equal(r.profilePath(dir), path.join(dir, 'IRIS_Browser_Profile'))
  const file = path.join(dir, 'iris-identity.json')
  const box = {
    encrypt: async (s) => Buffer.from(s).toString('base64'),
    decrypt: async (s) => ({ result: Buffer.from(s, 'base64').toString() })
  }
  const id = new r.IrisIdentity(file, box)
  await id.save({ name: 'IRIS', email: 'iris@example.test' })
  await id.credential('github.com', 'test', 'private-secret')
  const profile = await new r.IrisIdentity(file, box).profile()
  assert.deepEqual(profile.sites, ['https://github.com'])
  assert.doesNotMatch(JSON.stringify(profile), /private-secret/)
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /private-secret|iris@example/)
})
test('Aggiornamento chiave nel router, test attivi isolati e skip segnaposto', async () => {
  const cfg = r.brainConfig({
    mode: 'hybrid',
    providers: [
      { id: 'groq', enabled: true, encrypted: 'old' },
      { id: 'custom', enabled: true, baseUrl: 'https://server/v1' }
    ]
  })
  const next = await r.importBrainKey(cfg, 'groq', 'x'.repeat(25), async (key) => 'new' + key.length)
  assert.equal(next.providers[0].encrypted, 'new25')
  assert.equal(next.providers[0].enabled, true)
  assert.equal(cfg.providers[0].encrypted, 'old')
  const calls = []
  const pool = new r.BrainPool(
    async (cipher) => cipher,
    async (url, init) => {
      calls.push([url, init.headers.Authorization])
      return Response.json({ choices: [{ message: { content: 'OK' } }] })
    }
  )
  assert.match((await pool.testActive(next))[0], /Groq .*OK \(\d+ ms\)/)
  assert.deepEqual(calls, [['https://api.groq.com/openai/v1/chat/completions', 'Bearer new25']])
  assert.equal(r.ollamaUrl('https://server/v1'), r.localOllama)
  assert.equal(r.ollamaUrl(''), r.localOllama)
})
test('Contesto net.fetch, errore leggibile e fallback ibrido fino a Ollama locale', async () => {
  const net = {
    fetch: async function () {
      assert.equal(this, net)
      return 'bound'
    }
  }
  assert.equal(await load({ net }).transportFetch('https://example.test'), 'bound')
  const calls = []
  const m = load({}, async (url) => {
    calls.push(url)
    if (url.endsWith('/api/tags')) return Response.json({ models: [{ name: 'qwen3:8b' }] })
    if (url.endsWith('/api/chat'))
      return new Response(JSON.stringify({ message: { content: 'Locale' } }) + '\n')
    return Response.json({ data: [] })
  })
  const pool = new m.BrainPool(
    async () => '',
    async () => {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } })
    }
  )
  const cfg = m.brainConfig({ mode: 'hybrid', providers: [{ id: 'groq', enabled: true, encrypted: 'abc' }] })
  assert.match((await pool.testActive(cfg))[0], /Groq ECONNRESET/)
  await m.configureBrains(cfg, pool, () => {})
  const reply = await m.runModel(
    { text: 'ciao', context: [] },
    () => {},
    () => {}
  )
  assert.equal(reply.text, 'Locale')
  assert.ok(calls.includes('http://127.0.0.1:11434/api/chat'))
  calls.length = 0
  const telegram = await m.runModel(
    {text:'ciao',context:[],remoteSignal:new AbortController().signal},
    undefined,()=>assert.fail())
  assert.equal(telegram.text,'Locale')
  assert.deepEqual(calls,['http://127.0.0.1:11434/api/chat'])
  await m.configureBrains({...cfg, mode:'free'},pool,()=>{})
  calls.length=0
  await assert.rejects(m.runModel({text:'ciao',context:[],remoteSignal:new AbortController().signal},
    undefined,()=>assert.fail()),/ECONNRESET/)
  assert.deepEqual(calls,[])
})
test('Permessi anche in autonomia e parità IPC biunivoca', () => {
  for (const tool of ['telegram_send', 'phone_bridge', 'iris_identity_browser'])
    assert.equal(r.assessRequest({ tool, args: {} }, { autonomous: true }).risk, 'confirm')
  const read = (f) => fs.readFileSync(f, 'utf8')
  const allowed = read('src/preload.cjs')
    .match(/'([^']+)'\.split/)[1]
    .split(' ')
  const handlers = fs
    .readdirSync('src/main', { recursive: true })
    .filter((n) => n.endsWith('.ts'))
    .flatMap((n) => [...read(path.join('src/main', n)).matchAll(/\bhandle\(\s*'([^']+)'/g)].map((m) => m[1]))
  assert.deepEqual(handlers.sort(), allowed.sort())
  assert.equal(new Set(handlers).size, handlers.length)
  for (const name of allowed.filter((n) => /^(telegram-|identity-|brain-test-active)/.test(n)))
    assert.ok(read('src/renderer/src/Brains.tsx').includes("api('" + name + "'"))
})

test('Long polling avanza offset anche per messaggi scartati e si interrompe con stop', async (t) => {
  const offsets = [],
    answers = []
  const done = Promise.withResolvers()
  const tg = new r.TelegramBridge({ gpu: async () => '5070' }, async (url, init) => {
    const body = JSON.parse(init.body)
    if (url.endsWith('/getUpdates')) {
      offsets.push(body.offset)
      if (offsets.length === 1)
        return Response.json({
          ok: true,
          result: [7, 42, 99].map((id, i) => ({
            update_id: 100 + i,
            message: { ...msg(id, '/gpu'), date: Math.floor(Date.now() / 1000) }
          }))
        })
      done.resolve(init.signal)
      return new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(init.signal.reason))
      )
    }
    answers.push(body)
    return Response.json({ ok: true, result: true })
  })
  t.after(() => tg.stop())
  tg.start(r.telegramConfig({ enabled: true, allowedChatId: '42', botToken: '12:' + 'x'.repeat(30) }))
  const stop = await done.promise
  assert.deepEqual(offsets, [0, 103])
  assert.deepEqual(answers, [{ chat_id: '42', text: '5070' }])
  tg.stop()
  assert.equal(stop.aborted, true)
})

test('Gateway identità importa la chiave selezionata senza restituirla al modello', async () => {
  let tool, updated
  const key = 'x'.repeat(32)
  const browser = { at: (url) => url === 'https://console.groq.com/keys', selection: async () => key }
  r.registerIdentity({ register: (def) => (tool = def) }, {}, browser, async (provider, value) => {
    updated = await r.importBrainKey(r.brainConfig(), provider, value, async (s) => 'cipher-' + s.length)
  })
  const out = await tool.run(
    { action: 'auto_fetch_api_key', provider: 'groq' },
    { signal: new AbortController().signal }
  )
  assert.deepEqual(out, { updated: 'groq' })
  assert.equal(updated.providers[0].encrypted, 'cipher-32')
  assert.equal(updated.providers[0].enabled, false)
  assert.ok(!JSON.stringify(r.publicBrains(updated)).includes(key))
})

test('Typing immediato ogni 4 secondi, si ferma dopo la risposta e foto verificate', async t => {
  t.mock.timers.enable({apis:['setInterval']})
  let finish
  const {tg,calls} = bot(t,'42',{chat:()=>new Promise(resolve=>{finish=resolve})})
  const pending=tg.receive(msg(42,'ciao'))
  t.mock.timers.tick(7999)
  assert.equal(calls.length,2)
  t.mock.timers.tick(1)
  assert.deepEqual(calls.map(c=>c[0]),Array(3).fill('sendChatAction'))
  finish('Eccomi')
  await pending
  t.mock.timers.tick(12000)
  assert.equal(calls.length,4)
  assert.equal(calls.at(-1)[0],'sendMessage')
  for (const text of ['/screen','puoi mandarmi uno screenshot di tutti i monitor?']) {
    assert.deepEqual(await tg.receive(msg(42,text)),{status:'ok',verified:true})
    assert.equal(calls.at(-1)[0],'sendPhoto')
  }
})

test('Autonomia privata arriva agli strumenti PC senza estendersi a un altro turno', async t => {
  const registry = new r.ToolRegistry(), observed=[]
  const file = 'C:\\IRIS\\Attivita\\demo.txt'
  const requests = {pc_open_app:{id:'notepad'},pc_search:{query:'demo'},pc_read:{path:file},
    pc_write:{path:file,content:'ok'},pc_delete:{path:file},pc_terminal:{command:'Get-Date'},
    os_window_control:{action:'list'}}
  for (const [name,args] of Object.entries(requests)) {
    registry.register({name,agent:'PC Agent',category:'system',description:name,
      params:Object.fromEntries(Object.keys(args).map(k=>[k,{type:'string',description:k}])),
      run:async (_,ctx)=>{observed.push([name,ctx.autonomy]); return {verified:true}}})
  }
  const gateway = new r.ToolGateway(registry)
  const {tg} = bot(t,'42',{chat:async (text,signal,{autonomy})=>{
    for (const [name,args] of Object.entries(requests)) {
      const out = await gateway.execute(name,args,{signal,fromModel:true,userText:text,autonomy})
      assert.equal(out.status,'ok',name+' '+out.assessment.why)
    }
    return 'Fatto'
  }})
  await tg.receive(msg(7,'test'))
  assert.deepEqual(observed,[])
  await tg.receive(msg(42,'test'))
  assert.deepEqual(observed,Object.keys(requests).map(name=>[name,true]))
  assert.equal((await gateway.execute('pc_delete',requests.pc_delete,{fromModel:true})).status,'approval_required')
})

test('Una foto nitida per display attivo, anche con sorgenti duplicate e schermi identici', () => {
  const sources = ['2','2','3','1'].map(display_id=>({display_id,thumbnail:{
    isEmpty:()=>false, toJPEG:q=>{assert.equal(q,95);return Buffer.from('uguale')}
  }}))
  assert.equal(r.monitorPhotos([{id:1},{id:2}],sources).length,2)
  assert.throws(()=>r.monitorPhotos([{id:4}],sources),/Monitor/)
})

test('Turno Telegram senza renderer, gateway e provider reali nel bundle con SSE controllato', async (t) => {
  const m = load(),
    registry = new m.ToolRegistry(),
    observed = [],
    replies = [],
    bodies = []
  const gateway = new m.ToolGateway(registry)
  for (const name of ['pc_search', 'pc_open_app', 'os_gpu_stats', 'web_lookup']) {
    registry.register({
      name,
      category: 'system',
      description: name,
      params:
        name === 'os_gpu_stats'
          ? {}
          : { [name === 'pc_open_app' ? 'id' : 'query']: { type: 'string', required: true } },
      risk: 'read',
      async run(args, ctx) {
        observed.push([name, ctx.autonomy])
        if (name === 'pc_search') return { count: 1, results: ['C:\\Privato\\Steam.exe'] }
        if (name === 'pc_open_app') return { opened: 'Steam', pid: 1234, windowVerified: true }
        if (name === 'web_lookup')
          return { results: [{ title: 'Astronomia', url: 'https://example.test/astro' }] }
        return { temperature: 52 }
      }
    })
  }
  const queue = [
    { content: 'Ciao!' },
    { tool_calls: [{ function: { name: 'pc_search', arguments: '{"query":"steam"}' } }] },
    { content: 'Ho trovato Steam.' },
    { content: '{"iris_tool_call":{"name":"pc_open_app","arguments":{"id":"Steam"}}}' },
    { content: 'Steam è aperto.' },
    { tool_calls: [{ function: { name: 'os_gpu_stats', arguments: '{}' } }] },
    { content: '52 °C' },
    { tool_calls: [{ function: { name: 'web_lookup', arguments: '{"query":"buchi neri"}' } }] },
    { content: 'Risultati astronomici' }
  ]
  const pool = new m.BrainPool(
    async () => 'key',
    async (_, init) => {
      bodies.push(init.body)
      return new Response(
        'data: ' + JSON.stringify({ choices: [{ delta: queue.shift() }] }) + '\n\ndata: [DONE]\n\n'
      )
    }
  )
  await m.configureBrains(
    m.brainConfig({ mode: 'free', providers: [{ id: 'groq', enabled: true, encrypted: 'x' }] }),
    pool,
    () => {}
  )
  const chat = m.telegramChat({
    gateway,
    confirm: () => assert.fail(),
    thread: () => [],
    record:
      () =>
      (...args) =>
        replies.push(args)
  })
  const { tg, calls } = bot(t, '42', { chat })
  await tg.receive(msg(15, 'apri Steam'))
  for (const text of [
    'ciao',
    'Dove ho steam sul PC?',
    'Apri Steam',
    'temperatura GPU',
    'Fai una ricerca sui buchi neri'
  ])
    await tg.receive(msg(42, text))
  assert.equal(queue.length, 0)
  assert.deepEqual(observed, [
    ['pc_search', true],
    ['pc_open_app', true],
    ['os_gpu_stats', true],
    ['web_lookup', true]
  ])
  assert.equal(calls.filter(([n]) => n === 'sendMessage').length, 5)
  assert.match(replies[1][0], /Ho trovato Steam\./)
  assert.match(replies[1][0], /C:\\Privato\\Steam\.exe/)
  assert.equal(replies[1][1], true)
  assert.match(replies[2][0], /Steam è aperto\./)
  assert.match(replies[2][0], /Finestra verificata/)
  assert.equal(replies[3][0], '52 °C')
  assert.match(replies[4][0], /https:\/\/example.test\/astro/)
  assert.doesNotMatch(bodies.join(''), /Privato/)
  assert.ok(!replies.some(([text]) => /Ricerca parziale/i.test(text)))
})

test('Polling Telegram comunica la causa, conserva lo stack e oscura chiavi e token', async (t) => {
  let first = true,
    delivered
  const logged = []
  const sent = new Promise((resolve) => {
    delivered = resolve
  })
  const tg = new r.TelegramBridge(
    {
      diagnostic: (e) => logged.push(r.diagnosticStack(e)),
      chat: async () => {
        throw new AggregateError(
          [Error('Bearer secret https://api.telegram.org/bot123:abc/getMe https://test/?key=nascosta')],
          'API esaurite. Groq HTTP 429 · limite di richieste raggiunto'
        )
      }
    },
    async (url, init) => {
      if (url.endsWith('/getUpdates')) {
        if (!first)
          return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Error())))
        first = false
        return Response.json({
          ok: true,
          result: [{ update_id: 3, message: { ...msg(42, 'ciao'), date: Math.ceil(Date.now() / 1000) } }]
        })
      }
      if (url.endsWith('/sendMessage')) delivered(JSON.parse(init.body).text)
      return Response.json({ ok: true, result: true })
    }
  )
  t.after(() => tg.stop())
  tg.start(r.telegramConfig({ botToken: '123:' + 'x'.repeat(30), enabled: true, allowedChatId: '42' }))
  assert.match(await sent, /Groq HTTP 429/)
  assert.match(logged[0], /AggregateError.*\n\s+at /)
  assert.match(logged[0], /Causa:/)
  assert.doesNotMatch(logged[0], /secret|123:abc|nascosta/)
})
