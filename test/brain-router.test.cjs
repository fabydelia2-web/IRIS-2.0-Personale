const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
function load(fetchImpl = fetch, spawn = () => assert.fail('Avvio inatteso')) {
  const bundle = require('esbuild').buildSync({
    stdin: {
      resolveDir: process.cwd(),
      contents: ['brain-router', 'headless-browser', 'model']
        .map((name) => "export * from './src/main/" + name + "'")
        .join('\n')
    },
    bundle: true,
    platform: 'node',
    write: false,
    external: ['electron']
  }).outputFiles[0].text
  const m = { exports: {} }
  new Function('module', 'require', 'globalThis', bundle)(m,
    n => n === 'node:child_process' ? { ...require(n), spawn } : require(n), {fetch: fetchImpl})
  return m.exports
}
const r = load()
const config = (mode = 'free', n = 2) =>
  r.brainConfig({
    mode,
    providers: r
      .brainConfig()
      .providers.slice(0, n)
      .map((p) => ({ ...p, encrypted: 'cipher', enabled: true }))
  })
const ok = (message) => Response.json({ choices: [{ message }] })
const input = {
  text: 'Stato PC',
  live: { clipboard: 'SEGRETO' },
  profile: 'SEGRETO',
  context: [{ role: 'assistant', content: 'SEGRETO' }],
  memories: ['SEGRETO']
}
const signal = new AbortController().signal

test('Sonda e chat condividono fallback 404 Groq e Gemini REST nativo', async () => {
  for (const id of ['gemini','groq']) {
    const gemini = id === 'gemini'
    const cfg = r.brainConfig({mode:'free',providers:[{id,enabled:true,model:'old',encrypted:'cipher'}]})
    const calls = []
    const pool = new r.BrainPool(async () => 'a+b', async (url, init) => {
      const body = JSON.parse(init.body)
      calls.push({url,body})
      assert.equal(init.redirect,'error')
      assert.equal(init.headers.Authorization,gemini ? undefined : 'Bearer a+b')
      if (url.includes('/old:') || body.model === 'old') return new Response('',{status:404})
      return gemini ? Response.json({candidates:[{content:{parts:[{text:'OK'}]}}]}) : ok({content:'OK'})
    })
    assert.match((await pool.testActive(cfg))[0],/ · OK /)
    const result = await pool.turn(cfg,()=>{})([{role:'user',content:'ciao'}],[],signal)
    assert.equal(result.text,'OK')
    assert.equal(calls.length,4)
    if (gemini) {
      const base = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:'
      assert.equal(calls[1].url,base+'generateContent?key=a%2Bb')
      assert.equal(calls[3].url,base+'streamGenerateContent?alt=sse&key=a%2Bb')
      assert.equal(calls[3].body.contents[0].parts[0].text,'ciao')
    } else {
      assert.ok(calls.every(c=>c.url==='https://api.groq.com/openai/v1/chat/completions'))
      assert.equal(calls[1].body.max_tokens,1)
      assert.equal(calls[1].body.stream,false)
      assert.equal(calls[3].body.stream,true)
      assert.equal(calls[3].body.model,'llama-3.1-8b-instant')
    }
    await pool.turn(cfg,()=>{})([{role:'user',content:'ancora'}],[],signal)
    assert.equal(calls.length,5,'Il turno successivo riutilizza il modello già verificato')
    assert.equal(calls[4].url,calls[3].url)
    assert.equal(calls[4].body.model,calls[3].body.model)
    const saved=r.brainConfig({...cfg,providers:cfg.providers.map(p=>({...p,encrypted:'changed'}))})
    await pool.turn(saved,()=>{})([{role:'user',content:'nuovo profilo'}],[],signal)
    assert.equal(calls.length,7,'Un nuovo profilo riparte dal modello configurato')
  }
})

test('SSE progressivo prima di EOF e senza duplicati su tutti i provider cloud principali', async () => {
  for (const id of ['groq','openrouter','gemini']) {
    const m = load(), chunks = []
    let controller
    const response = new ReadableStream({start(c){controller=c}})
    const pool = new m.BrainPool(async ()=>'key',async ()=>new Response(response))
    const cfg = m.brainConfig({mode:'free',providers:[{id,enabled:true,encrypted:'cipher'}]})
    await m.configureBrains(cfg,pool,()=>{})
    const pending = m.runModel(input,x=>chunks.push(x),()=>assert.fail())
    const push = text => {
      const payload = id === 'gemini' ? {candidates:[{content:{parts:[{text}]}}]} : {choices:[{delta:{content:text}}]}
      const data = Buffer.from('data: '+JSON.stringify(payload)+'\r\n\r\n')
      controller.enqueue(data.subarray(0,8))
      controller.enqueue(data.subarray(8))
    }
    push('Caffè ')
    await new Promise(setImmediate)
    assert.deepEqual(chunks,['Caffè '])
    push('pronto')
    controller.close()
    assert.equal((await pending).text,'Caffè pronto')
    assert.deepEqual(chunks,['Caffè ','pronto'])
  }
})

test('Ollama locale riavviato una volta per richieste concorrenti, mai su LAN o HTTP 503', async () => {
  const starts = []
  let ready = false
  const m = load(async url => {
    if (url.includes('192.168')) throw Error('net::ERR_CONNECTION_REFUSED')
    if (!ready) throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })
    return Response.json({ models: [{}] })
  }, (exe, args, opts) => {
    starts.push([path.basename(exe), args, opts.windowsHide, opts.env.OLLAMA_HOST])
    ready = true
    return { once() {}, unref() {}, exitCode: null }
  })
  await assert.rejects(m.testOllama('http://192.168.1.10:11434'), /REFUSED/)
  assert.deepEqual(await Promise.all([m.testOllama(''), m.testOllama('')]), [1, 1])
  assert.equal(starts.length, 1)
  assert.match(starts[0][0], /^ollama(?:\.exe)?$/i)
  assert.deepEqual(starts[0].slice(1), [['serve'], true, '127.0.0.1:11434'])
  await assert.rejects(load(async () => new Response('', {status:503})).testOllama(''), /503/)
})

test('Pool persistente, credenziali oscurate, cambio rapido e isolamento del custom', async () => {
  const cfg = await r.updateBrains(
    r.brainConfig(),
    {
      mode: 'free',
      providers: [{ id: 'custom', baseUrl: 'https://example.org/v1', key: 'abc', enabled: true, model: 'x' }]
    },
    async (key) => 'cifrata'
  )
  assert.equal(cfg.providers.length, 7)
  assert.doesNotMatch(JSON.stringify(cfg), /abc/)
  assert.doesNotMatch(JSON.stringify(r.publicBrains(cfg)), /cifrata/)
  const next = await r.updateBrains(JSON.parse(JSON.stringify(cfg)), { mode: 'hybrid' })
  assert.equal(next.providers.at(-1).encrypted, 'cifrata')
  const changed = await r.updateBrains(next, {
    providers: [{ ...next.providers.at(-1), baseUrl: 'https://example.net/v1' }]
  })
  assert.equal(changed.providers.at(-1).encrypted, '')
})

test('429, timeout, 401, 403 e 503 ruotano senza esporre errori e rispettano il cooldown', async () => {
  const hosts = []
  const pool = new r.BrainPool(
    async () => 'key',
    async (url, init) => {
      hosts.push(new URL(url).hostname)
      if (!url.includes('googleapis')) assert.equal(init.headers.Authorization, 'Bearer key')
      if (hosts.length === 2)
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('timeout non scattato')), 500)
          init.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(init.signal.reason)
          })
        })
      if (hosts.length <= 5) return new Response('', { status: [429, 0, 401, 403, 503][hosts.length - 1] })
      return ok({ content: 'risposta' })
    },
    50
  )
  for (let i = 0; i < 2; i++) {
    const answer = await pool.turn(config('free', 6), () => {})([], [], signal)
    assert.equal(answer.text, 'risposta')
  }
  assert.deepEqual(hosts, [
    'api.groq.com',
    'openrouter.ai',
    'generativelanguage.googleapis.com',
    'api.cerebras.ai',
    'api.sambanova.ai',
    'api.mistral.ai',
    'api.mistral.ai'
  ])
})

test('Stop manuale non passa alla prossima API', async () => {
  const stop = new AbortController()
  let calls = 0
  const pool = new r.BrainPool(
    async () => '',
    async () => {
      calls++
      stop.abort()
      throw Error()
    }
  )
  await assert.rejects(pool.turn(config(), () => {})([], [], stop.signal), { name: 'AbortError' })
  assert.equal(calls, 1)
})

test('Zero GPU senza discovery locale, clipboard o cronologia privata, fallback dopo tool senza rieseguirlo', async () => {
  const bodies = [],
    active = []
  const m = load(async () => {
    throw Error('Chiamata locale inattesa')
  })
  const pool = new r.BrainPool(
    async () => 'key',
    async (url, init) => {
      bodies.push(init.body)
      if (bodies.length === 1) return ok({ tool_calls: [{ function: { name: 'pc_info', arguments: '{}' } }] })
      if (bodies.length === 2) return new Response('', { status: 429 })
      return ok({ content: 'Fatto' })
    }
  )
  await m.configureBrains(config(), pool, (name) => active.push(name))
  let count = 0
  const result = await m.runModel(
    {
      ...input,
      availableTools: [{ name: 'pc_info', description: 'Stato', schema: { type: 'object', properties: {} } }]
    },
    () => {},
    async () => {
      count++
      return { status: 'ok', result: { verified: true, after: 'SEGRETO' } }
    }
  )
  assert.equal(result.text, 'Fatto')
  assert.equal(count, 1)
  assert.equal(result.routing.provider, 'OpenRouter Free')
  assert.deepEqual(active, ['Groq', 'Groq', 'OpenRouter Free'])
  assert.doesNotMatch(bodies.join(''), /SEGRETO/)
  assert.match(bodies[2], /Esito locale/)
  assert.deepEqual(r.localExtras({ provider: 'openai-compatible' }, input.live, []), [])
})

test('Ibrido passa a Ollama LAN, keep_alive e appunti soltanto nella richiesta locale', async () => {
  const base = 'http://192.168.1.23:11434'
  const sent = []
  const m = load(async (url, init) => {
    if (url.endsWith('/api/tags')) return Response.json({ models: [{ name: 'qwen3:8b' }] })
    if (url.endsWith('/api/show')) return Response.json({})
    if (url.endsWith('/models')) return Response.json({ data: [] })
    sent.push({ url, ...JSON.parse(init.body) })
    return new Response(JSON.stringify({ message: { content: 'Locale' } }) + '\n')
  })
  const cloud = []
  const pool = new r.BrainPool(
    async () => '',
    async (url, init) => {
      cloud.push(init.body)
      return new Response('', { status: 503 })
    }
  )
  for (const ttl of ['30s', '5m', '0']) {
    await m.configureBrains(
      { ...config('hybrid'), ollamaBaseUrl: base, ollamaKeepAlive: ttl },
      pool,
      () => {}
    )
    const result = await m.runModel(
      input,
      () => {},
      () => {}
    )
    assert.equal(result.text, 'Locale')
    assert.equal(sent.at(-1).url, base + '/api/chat')
    assert.equal(sent.at(-1).messages[0].role, 'system')
    assert.match(sent.at(-1).messages[0].content, /conciso, brillante e proattivo/)
    assert.equal(sent.at(-1).keep_alive, ttl === '0' ? 0 : ttl)
    assert.match(JSON.stringify(sent.at(-1).messages), /SEGRETO/)
  }
  assert.equal(cloud.length, 6)
  assert.doesNotMatch(cloud.join(''), /SEGRETO/)
  assert.equal(r.brainConfig().ollamaKeepAlive, '30s')
  assert.equal(r.brainConfig().ollamaBaseUrl, 'http://127.0.0.1:11434')
  assert.throws(() => r.ollamaUrl('https://api.example.org'))
  assert.throws(() => r.ollamaUrl('http://192.168.1.1@example.com'))
  assert.equal(await m.testOllama(base), 1)
})

test('TypeError: fetch fallito attiva fallback pulito sul provider successivo', async () => {
  const bodies = [],
    active = []
  const m = load(async () => {
    throw Error('Chiamata locale inattesa')
  })
  const pool = new m.BrainPool(
    async () => 'key',
    async (url, init) => {
      bodies.push(init.body)
      // Primo provider: lancia TypeError simulato (come su Windows 11 con undici)
      if (bodies.length === 1) return Promise.reject(new TypeError('fetch failed'))
      // Secondo provider: restituisce successo
      return ok({ content: 'Fatto dal provider di fallback' })
    }
  )
  const cfg = await r.updateBrains(
    r.brainConfig({
      mode: 'free',
      providers: [
        { id: 'groq', enabled: true, model: 'llama-3.3-70b-versatile', encrypted: 'cipher' },
        { id: 'openrouter', enabled: true, model: 'openrouter/free', encrypted: 'cipher' }
      ]
    }),
    {
      mode: 'free',
      providers: [
        { id: 'groq', enabled: true, model: 'llama-3.3-70b-versatile', encrypted: 'cipher' },
        { id: 'openrouter', enabled: true, model: 'openrouter/free', encrypted: 'cipher' }
      ]
    },
    async (key) => 'cifrata'
  )
  await m.configureBrains(cfg, pool, name => active.push(name))
  const result = await m.runModel(input, () => {}, () => assert.fail('Tool inatteso'))
  assert.equal(result.text, 'Fatto dal provider di fallback')
  assert.deepEqual(active, ['Groq', 'OpenRouter Free'])
  assert.deepEqual(bodies.map(body => JSON.parse(body).model), ['llama-3.3-70b-versatile', 'openrouter/free'])
  assert.equal(result.routing.provider, 'OpenRouter Free')
})

test('IPC 1:1, inclusi i tre canali cervelli e il loro utilizzo React', () => {
  const read = (f) => fs.readFileSync(f, 'utf8')
  const allowed = read('src/preload.cjs')
    .match(/'([^']+)'\.split/)[1]
    .split(' ')
  const handlers = fs
    .readdirSync('src/main', { recursive: true })
    .filter((x) => x.endsWith('.ts'))
    .flatMap((x) => [...read(path.join('src/main', x)).matchAll(/\bhandle\(\s*'([^']+)'/g)].map((m) => m[1]))
  assert.deepEqual(allowed.sort(), handlers.sort())
  assert.equal(new Set(handlers).size, handlers.length)
  for (const name of ['brain-get', 'brain-save', 'brain-test']) {
    assert.ok(allowed.includes(name))
    assert.ok(
      (read('src/renderer/src/main.tsx') + read('src/renderer/src/Brains.tsx')).includes("api('" + name + "'")
    )
  }
})

test('Playwright su HTTP 200 generico cerca su DuckDuckGo, conserva la pagina pertinente', async () => {
  const tools = {}
  r.registerBrowser({ register: (t) => (tools[t.name] = t) }, (name, payload) =>
    JSON.parse(
      execFileSync(
        'python',
        [
          '-B',
          '-c',
          String.raw`
import json,sys
from scripts.os_bridge import run
from playwright.async_api import Page
original=Page.route
async def route(page,pattern,guard):
    async def serve(route):
        url=route.request.url
        body='<h1>Benvenuti sul sito</h1>'
        if 'duckduckgo.com' in url:
            body='<div class="result"><a class="result__a" href="https://found.test/gpu">RTX 5070</a><span class="result__snippet">12 GB</span></div>'
        elif '/gpu' in url: body='Specifiche RTX 5070'
        await route.fulfill(status=200,content_type='text/html',body=body)
    await original(page,pattern,serve)
Page.route=route
print(json.dumps(run(sys.argv[1],json.load(sys.stdin))))
`,
          name
        ],
        { input: JSON.stringify(payload), encoding: 'utf8', windowsHide: true }
      )
    )
  )
  const ctx = { signal, userText: 'Cerca le specifiche RTX 5070 su https://example.test/?token=privato' }
  const [a, b] = await tools.bg_web_task.run(
    {
      plan: {
        tasks: [{ url: 'https://example.test/' }, { url: 'https://example.test/gpu', query: 'RTX 5070' }]
      }
    },
    ctx
  )
  assert.equal(a.fallback, 'DuckDuckGo')
  assert.equal(a.originalStatus, 200)
  assert.match(a.query, /rtx 5070/)
  assert.doesNotMatch(a.query, /privato/)
  assert.deepEqual(a.results, [{ title: 'RTX 5070', url: 'https://found.test/gpu', snippet: '12 GB' }])
  assert.equal(b.fallback, undefined)
  assert.match(b.text, /RTX/)
  const [c] = await tools.bg_browse.run({ url: 'https://example.test/', query: 'RTX 5070' }, ctx)
  assert.equal(c.fallback, 'DuckDuckGo')
})

test('Contesto PC, HUD e TG in chat da desktop e telefono, anche con tool nativi Gemini', async () => {
  const m = load(), bodies = []
  const pool = new m.BrainPool(async ()=>'key',async (_, init)=>{
    bodies.push(JSON.parse(init.body))
    const part = bodies.length === 1 ? {functionCall:{name:'pc_info',args:{}}} : {text:'Continuiamo'}
    return new Response('data: '+JSON.stringify({candidates:[{content:{parts:[part]}}]})+'\n')
  })
  await m.configureBrains(m.brainConfig({mode:'free',providers:[{id:'gemini',enabled:true,encrypted:'cipher'}]}),pool,()=>{})
  const thread = ['[PC] uno','[HUD] due','[TG] tre']
  const answers = []
  for (const remoteSignal of [undefined, signal]) {
    const reply = await m.runModel({...input,thread,remoteSignal,onAnswer:t=>answers.push(t),
      availableTools:[{name:'pc_info',description:'Stato',schema:{type:'object',properties:{}}}]},
      undefined,async name=>{
        assert.equal(name,'pc_info')
        return {status:'ok', result:{verified:true}}
      })
    assert.equal(reply.text,'Continuiamo')
  }
  assert.equal(bodies.length,3)
  assert.deepEqual(answers,['Continuiamo','Continuiamo'])
  for (const body of bodies) {
    assert.ok(body.systemInstruction.parts[0].text.includes('IRIS'))
    assert.ok(body.contents.some(c=>c.parts[0].text.includes(thread.join('\n'))))
    assert.equal(body.tools[0].functionDeclarations[0].name,'pc_info')
  }
})

test('Sintesi dopo tre proposte identiche, nessun token tecnico e nessun tool nella richiesta finale', async () => {
  const m = load(), chunks = [], requests = []
  const pool = new m.BrainPool(async ()=>'key',async (_, init)=>{
    const body = JSON.parse(init.body)
    requests.push(body)
    if (requests.length>3) return ok({content:'Ho letto la prima parte.'})
    return ok({content:'{"iris_tool_call":{"name":"pc_read","arguments":{}}}'})
  })
  await m.configureBrains(config('free',1),pool,()=>{})
  let reads=0
  const reply=await m.runModel({...input,availableTools:[{name:'pc_read',description:'file',schema:{properties:{}}}]},
    chunk=>chunks.push(chunk),async ()=>{reads++;return {status:'ok',result:{verified:true}}})
  assert.equal(reads,2)
  assert.equal(requests.length,4)
  assert.equal(requests.at(-1).tools,undefined)
  assert.match(requests.at(-1).messages.at(-1).content,/cosa resta/)
  assert.deepEqual(chunks,[reply.text])
})

test('OpenRouter consulta il catalogo dopo 429, esclude modelli a pagamento, conserva il modello effettivo', async () => {
  const cfg = r.brainConfig({
    mode: 'free',
    providers: [{ id: 'openrouter', enabled: true, encrypted: 'cipher' }]
  })
  const ids = [],
    reports = []
  const pool = new r.BrainPool(
    async () => 'key',
    async (url, init) => {
      if (url.endsWith('/models')) {
        assert.equal(init.headers, undefined)
        return Response.json({
          data: [
            { id: 'a/paid' },
            { id: 'a/non-gratis:free', pricing: { prompt: '1', completion: '2' } },
            { id: 'a/no-tools:free', supported_parameters: ['temperature'] },
            { id: 'qwen/qwen-2.5-72b-instruct:free', supported_parameters: ['tools'] }
          ]
        })
      }
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions')
      assert.equal(init.headers.Authorization, 'Bearer key')
      assert.ok(init.headers['HTTP-Referer'])
      assert.equal(init.headers['X-Title'], 'IRIS 2.0 Personale')
      const body = JSON.parse(init.body)
      ids.push(body.model)
      if (body.model === 'openrouter/free') return Response.json({ error: { code: 429 } }, { status: 429 })
      const part = { model: 'qwen/effettivo:free', choices: [{ message: { content: 'OK' } }] }
      return new Response(JSON.stringify(part, null, 2))
    }
  )
  assert.match((await pool.testActive(cfg))[0], /qwen\/effettivo:free · OK \(\d+ ms\)/)
  const turn = pool.turn(cfg, (_, id) => reports.push(id))
  for (let i = 0; i < 2; i++) assert.equal((await turn([], [], signal)).text, 'OK')
  const fallback = 'qwen/qwen-2.5-72b-instruct:free'
  assert.deepEqual(ids, ['openrouter/free', fallback, 'openrouter/free', fallback, fallback])
  assert.equal(reports.at(-1), 'qwen/effettivo:free')
})

test('Groq gestisce il modello ritirato e ricompone una chiamata SSE fino a DONE senza attendere EOF', async () => {
  const ids = []
  const pool = new r.BrainPool(
    async () => 'key',
    async (_, init) => {
      const { model } = JSON.parse(init.body)
      ids.push(model)
      if (ids.length < 3) return Response.json({ error: { code: 'model_decommissioned' } }, { status: 400 })
      const frames = [{ name: 'pc_search', arguments: '{"que' }, { arguments: 'ry":"caffè"}' }]
        .map(
          (fn) =>
            'data: ' +
            JSON.stringify({ choices: [{ delta: { tool_calls: [{ index: 0, function: fn }] } }] }) +
            '\n\n'
        )
        .join('')
      return new Response(
        new ReadableStream({
          start(c) {
            for (const b of Buffer.from(frames + 'data: [DONE]\n\n')) c.enqueue(Uint8Array.of(b))
          }
        })
      )
    }
  )
  const out = await pool.turn(config('free', 1), () => {})([], [], signal)
  assert.deepEqual(ids, ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'openai/gpt-oss-20b'])
  assert.deepEqual(out.toolCalls[0].function, { name: 'pc_search', arguments: { query: 'caffè' } })
})

test('Gemini REST con header, strumenti senza parametri, fallback JSON e pensieri esclusi', async () => {
  const cfg = r.brainConfig({ mode: 'free', providers: [{ id: 'gemini', encrypted: 'x', enabled: true }] })
  const bodies = []
  const pool = new r.BrainPool(
    async () => 'a+b',
    async (url, init) => {
      assert.match(url, /:streamGenerateContent\?alt=sse&key=a%2Bb$/)
      assert.equal(init.headers['x-goog-api-key'], 'a+b')
      assert.equal(init.headers.Authorization, undefined)
      const b = JSON.parse(init.body)
      bodies.push(b)
      if (b.tools) return Response.json({ error: { message: 'tools unsupported' } }, { status: 400 })
      return Response.json({
        modelVersion: 'gemini-3.6-flash',
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'segreto' },
                { text: '{"iris_tool_call":{"name":"os_gpu_stats","arguments":{}}}' }
              ]
            }
          }
        ]
      })
    }
  )
  const out = await pool.turn(cfg, () => {})(
    [
      { role: 'system', content: 'IRIS' },
      { role: 'assistant', content: 'ciao' },
      { role: 'user', content: 'GPU' }
    ],
    [{ function: { name: 'os_gpu_stats', parameters: { type: 'object', properties: {} } } }],
    signal
  )
  assert.equal(bodies[0].contents[0].role, 'model')
  assert.equal(bodies[0].tools[0].functionDeclarations[0].parametersJsonSchema, undefined)
  assert.match(bodies[1].systemInstruction.parts[0].text, /iris_tool_call/)
  assert.equal(bodies[1].tools, undefined)
  assert.equal(JSON.parse(out.text).iris_tool_call.name, 'os_gpu_stats')
})

test('Mistral e Custom conservano i percorsi Azure e v1 senza duplicazioni', async () => {
  for (const [id, baseUrl, target] of [
    ['mistral', '', 'https://api.mistral.ai/v1/chat/completions'],
    [
      'custom',
      'https://models.inference.ai.azure.com/',
      'https://models.inference.ai.azure.com/chat/completions'
    ],
    ['custom', 'https://example.test/', 'https://example.test/v1/chat/completions'],
    ['custom', 'https://example.test/chat/completions', 'https://example.test/chat/completions'],
    ['custom', 'https://example.test/v1/chat/completions/', 'https://example.test/v1/chat/completions']
  ]) {
    const cfg = r.brainConfig({
      mode: 'free',
      providers: [{ id, enabled: true, baseUrl, model: 'x', encrypted: 'x' }]
    })
    const pool = new r.BrainPool(
      async () => 'test',
      async (url) => {
        assert.equal(url, target)
        return ok({ content: 'OK' })
      }
    )
    assert.match((await pool.testActive(cfg))[0], / · x · OK /)
    assert.equal((await pool.turn(cfg, () => {})([], [], signal)).text, 'OK')
  }
})

test('Sonda locale genera davvero con il modello installato e rispetta keep_alive e Solo Locale', async () => {
  const requests = []
  const m = load(async (url, init) => {
    if (url.endsWith('/tags')) return Response.json({ models: [{ model: 'qwen3:8b' }] })
    if (url.endsWith('/show')) return Response.json({})
    assert.equal(url, 'http://192.168.1.50:11434/api/chat')
    requests.push(JSON.parse(init.body))
    return Response.json({ message: { content: 'OK' } })
  })
  await m.configureBrains(
    { ...config('local'), ollamaBaseUrl: 'http://192.168.1.50:11434', ollamaKeepAlive: '0' },
    { turn: () => assert.fail('cloud inatteso') },
    () => {}
  )
  assert.match(await m.probeLocalModel(), /Ollama · qwen3:8b · OK/)
  assert.equal((await m.runModel({ text: 'ciao', context: [], remoteSignal: signal })).text, 'OK')
  assert.deepEqual(
    requests.map((x) => x.keep_alive),
    [0, 0]
  )
})

test('Errore SSE dopo un token visibile non duplica la risposta su un altro provider', async () => {
  let requests = 0
  const chunks = []
  const pool = new r.BrainPool(
    async () => 'key',
    async () => {
      requests++
      return new Response(
        'data: {"choices":[{"delta":{"content":"inizio"}}]}\n\ndata: {"error":{"code":429}}\n\n'
      )
    }
  )
  await assert.rejects(
    pool.turn(config(), () => {})([], [], signal, (s) => chunks.push(s)),
    /interrotta.*429/
  )
  assert.equal(requests, 1)
  assert.deepEqual(chunks, ['inizio'])
})

test('Gemini ripiega sul protocollo JSON se finishReason segnala una chiamata malformata', async () => {
  const cfg = r.brainConfig({
    mode: 'free',
    providers: [{ id: 'gemini', enabled: true, model: 'models/gemini-3.6-flash', encrypted: 'x' }]
  })
  let calls = 0
  const pool = new r.BrainPool(
    async () => 'key',
    async (url, init) => {
      assert.match(url, /models\/gemini-3.6-flash:/)
      calls++
      const body = JSON.parse(init.body)
      if (body.tools) return Response.json({ candidates: [{ finishReason: 'MALFORMED_FUNCTION_CALL' }] })
      assert.match(body.systemInstruction.parts[0].text, /iris_tool_call/)
      return Response.json({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] })
    }
  )
  const response = await pool.turn(cfg, () => {})(
    [
      { role: 'system', content: 'IRIS' },
      { role: 'user', content: 'ciao' }
    ],
    [{ function: { name: 'weather', parameters: { type: 'object', properties: {} } } }],
    signal
  )
  assert.equal(response.text, 'OK')
  assert.equal(calls, 2)
})
