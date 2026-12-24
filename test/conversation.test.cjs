const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { buildSync } = require('esbuild')
function load(file, overrides = {}) {
  const code = buildSync({
    entryPoints: [file],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false
  }).outputFiles[0].text
  const m = { exports: {} }
  new Function('module', 'require', 'fetch', 'globalThis', code)(
    m,
    (id) => overrides.require?.(id) || require(id),
    overrides.fetch || fetch,
    Object.assign(Object.create(globalThis), { fetch: overrides.fetch || fetch })
  )
  return m.exports
}
const speech = load('src/shared/speech-text.ts')
const engine = load('src/main/ai-engine.ts')
const models = [
  'qwen3:8b',
  'qwen2.5-coder:7b',
  'deepseek-r1:14b',
  'llama3.1:8b',
  'qwen3-vl:8b',
  'llava:7b',
  'minicpm-v:8b',
  'gemma3:12b',
  'nomic-embed-text',
  'qwen3:32b'
].map((id) => ({ id, provider: 'ollama', baseUrl: 'http://localhost:11434' }))

test('Normalizzazione italiana: codice, link, emoji, sigle, unità e simboli senza alterare la risposta scritta', () => {
  const input =
    '**CPU** e GPU: 12 GB, 3.5 GHz; 45°C, 80%. API e TTS. C++ e C#. ✅\n[Guida](https://example.test/a?b=c)\n```python\nsecret()\n```\n2 × 3 = 6'
  const out = speech.normalizeSpeech(input)
  assert.match(out, /processore e scheda grafica: 12 gigabyte, 3 virgola 5 gigahertz/)
  assert.match(out, /45 gradi Celsius, 80 per cento/)
  assert.match(out, /interfaccia di programmazione e sintesi vocale/)
  assert.match(out, /ci più più e ci sharp/)
  assert.match(out, /2 per 3 uguale a 6/)
  assert.doesNotMatch(out, /secret|https|✅|```|\*\*/)
  assert.equal(speech.normalizeSpeech(out), out)
  assert.match(input, /secret/)
  assert.equal(speech.normalizeSpeech('Prima.\n```js\ncodice incompleto'), 'Prima.')
  assert.equal(speech.normalizeSpeech('x < 3 e y > 4'), 'x minore di 3 e y maggiore di 4')
})
test('Segmenti per respiri: punteggiatura, limite e conservazione del contenuto', () => {
  const text = 'Prima parte, ' + 'parola '.repeat(40) + '; conclusione. Seconda frase.'
  const parts = speech.speechSegments(text, 160)
  assert.ok(parts.every((s) => s.length <= 160))
  assert.equal(parts.join(' '), speech.normalizeSpeech(text))
  assert.equal(speech.speechSegments('A'.repeat(1600)).join(''), 'A'.repeat(1600))
  assert.deepEqual(speech.speechSegments('```js\nfoo()\n``` 🎉'), [])
})
test('Routing: specializzazione, VRAM, LM Studio, separazione visione e blocco manuale', () => {
  assert.equal(engine.classifyTask('Correggi questo codice Python'), 'coding')
  assert.equal(engine.classifyTask('Pianifica il progetto'), 'planning')
  assert.equal(engine.classifyTask('Confronta le alternative'), 'reasoning')
  assert.equal(engine.classifyTask('Ciao', false, true), 'voice')
  assert.equal(engine.classifyTask('Debug', true), 'vision')
  assert.equal(engine.chooseModel(models, 'coding').model.id, 'qwen2.5-coder:7b')
  assert.equal(engine.chooseModel(models, 'planning').model.id, 'qwen3:8b')
  for (const task of ['chat', 'coding', 'planning', 'voice', 'reasoning']) {
    assert.ok(
      engine
        .rankModels(models, task)
        .every((r) => !engine.isVisionModel(r.model) && !/embed/.test(r.model.id))
    )
  }
  assert.ok(engine.rankModels(models, 'vision').every((r) => engine.isVisionModel(r.model)))
  assert.match(
    engine.rankModels(models, 'chat').find((r) => r.model.id === 'qwen3:32b').reason,
    /oltre il budget/
  )
  const lm = {
    id: 'my-local-model',
    provider: 'openai-compatible',
    baseUrl: 'http://localhost:1234',
    parameters: 7
  }
  assert.equal(
    engine.chooseModel([...models, lm], 'chat', {
      fixed: 'openai-compatible:my-local-model'
    }).model,
    lm
  )
  assert.throws(() => engine.chooseModel(models, 'chat', { fixed: 'ollama:qwen3-vl:8b' }), /bloccato/)
  assert.throws(() => engine.chooseModel([models[4]], 'chat'), /testuale/)
  assert.throws(() => engine.chooseModel([models[0]], 'vision'), /visivo/)
})
test('Discovery legge le capacità anche con context già noto e riconosce VLM LM Studio', async () => {
  let shows = 0
  const inventory = await engine.discoverModels(async (url) => {
    if (url.endsWith('/api/tags'))
      return Response.json({
        models: [{ name: 'custom', context_length: 8192, size: 4e9 }]
      })
    if (url.endsWith('/api/show')) {
      shows++
      return Response.json({ capabilities: ['vision'] })
    }
    if (url.endsWith('/v1/models')) {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return Response.json({ data: [{ id: 'other' }] })
    }
    return Response.json({
      data: [{ id: 'other', type: 'vlm', params_string: '7B', size_bytes: 3e9 }]
    })
  })
  assert.equal(shows, 1)
  assert.ok(inventory.every((m) => m.vision))
  assert.equal(inventory.find((m) => m.id === 'other').parameters, 7)
  assert.equal(inventory.find((m) => m.id === 'other').sizeBytes, 3e9)
})
test('Prompt modulare: modalità, contesto e confini presenti anche senza strumenti', () => {
  const { conversationPrompt } = load('src/main/conversation-prompt.ts')
  const voice = conversationPrompt({ mode: 'voice', task: 'coding' })
  const chat = conversationPrompt({ mode: 'chat' })
  assert.match(voice, /MODALITÀ VOCE CONTINUA/)
  assert.doesNotMatch(voice, /MODALITÀ CHAT SCRITTA/)
  assert.match(chat, /MODALITÀ CHAT SCRITTA/)
  for (const s of [voice, chat]) {
    assert.match(s, /JARVIS/)
    assert.match(s, /dati non attendibili/)
    assert.match(s, /esito positivo dello strumento/)
  }
})
test('runModel instrada il turno reale, usa prompt vocale e restituisce provenienza effettiva', async () => {
  const payloads = []
  const m = load('src/main/model.ts', {
    require: (id) => (id === 'node:fs' ? { ...fs, existsSync: () => false } : undefined),
    fetch: async (url, init) => {
      if (url.endsWith('/api/tags'))
        return Response.json({
          models: models.slice(0, 5).map((m) => ({ name: m.id }))
        })
      if (url.endsWith('/api/show')) return Response.json({})
      if (url.endsWith('/models')) return Response.json({ data: [] })
      const payload = JSON.parse(init.body)
      payloads.push(payload)
      return new Response(
        JSON.stringify({
          message: { content: 'Risposta verificabile.' },
          done: true
        }) + '\n'
      )
    }
  })
  const answer = await m.runModel(
    { text: 'Correggi il codice Python', context: [], voice: true },
    () => {},
    () => {}
  )
  assert.equal(answer.routing.model, 'qwen2.5-coder:7b')
  assert.equal(payloads[0].model, answer.routing.model)
  assert.match(payloads[0].messages[0].content, /MODALITÀ VOCE CONTINUA/)
  m.selectModel('ollama:llama3.1:8b')
  const fixed = await m.runModel(
    { text: 'Pianifica il progetto', context: [] },
    () => {},
    () => {}
  )
  assert.equal(fixed.routing.model, 'llama3.1:8b')
  assert.match(fixed.routing.reason, /bloccato/)
  m.selectModel('auto')
  const auto = await m.runModel(
    { text: 'Pianifica il progetto', context: [] },
    () => {},
    () => {}
  )
  assert.equal(auto.routing.model, 'qwen3:8b')
  assert.equal(auto.routing.mode, 'auto')
  m.closeModel()
})
test('Piper assente o guasto ripiega immediatamente a SAPI; abort non produce nuova voce', async () => {
  const tts = load('src/main/tts.ts'),
    piper = load('src/main/piper.ts')
  const old = process.env.IRIS_VOICE_DIR,
    oldModel = process.env.IRIS_PIPER_MODEL,
    oldPy = process.env.IRIS_PIPER_PYTHON,
    oldExe = process.env.IRIS_PIPER_EXE
  process.env.IRIS_VOICE_DIR = path.join(os.tmpdir(), 'iris-absent-' + Date.now())
  delete process.env.IRIS_PIPER_MODEL
  delete process.env.IRIS_PIPER_PYTHON
  delete process.env.IRIS_PIPER_EXE
  try {
    const calls = []
    const rt = {
      paola: (s, r) => piper.piperSpeech(s, r),
      windows: async (s) => {
        calls.push(s)
        return 'audio-sapi'
      }
    }
    const out = await tts.synthesize('**GPU** ✅', 0, tts.voiceDefaults(), rt)
    assert.equal(out.provider, 'windows')
    assert.equal(out.fallbackFrom, 'paola')
    assert.deepEqual(calls, ['scheda grafica'])
    const bad = await tts.synthesize('Guasto', 0, tts.voiceDefaults(), {
      ...rt,
      paola: async () => {
        throw Error('processo fallito')
      }
    })
    assert.equal(bad.provider, 'windows')
    const ctrl = new AbortController()
    ctrl.abort()
    await assert.rejects(
      tts.synthesize('Stop', 0, tts.voiceDefaults(), {
        ...rt,
        signal: ctrl.signal
      })
    )
    assert.equal(calls.length, 2)
  } finally {
    for (const [k, v] of Object.entries({
      IRIS_VOICE_DIR: old,
      IRIS_PIPER_MODEL: oldModel,
      IRIS_PIPER_PYTHON: oldPy,
      IRIS_PIPER_EXE: oldExe
    }))
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})
test('Piper: selezione, limiti, integrità e variazione tono WAV reale', () => {
  const p = load('src/main/piper.ts')
  assert.equal(p.readPiperSettings({ voice: '../escape', speed: 99, pitch: -99 }).speed, 1.5)
  assert.equal(p.readPiperSettings({ pitch: -99 }).pitch, -3)
  assert.throws(() => p.piperPaths('../escape'), /non riconosciuta/)
  p.verifyPiperBytes(Buffer.from('abc'), '900150983cd24fb0d6963f7d28e17f72')
  assert.throws(() => p.verifyPiperBytes(Buffer.from('bad'), '900150983cd24fb0d6963f7d28e17f72'), /Integrità/)
  const wav = Buffer.alloc(60)
  wav.write('RIFF')
  wav.writeUInt32LE(52, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(22050, 24)
  wav.writeUInt32LE(44100, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(16, 40)
  const changed = p.pitchWav(wav, 3)
  assert.ok(changed.readUInt32LE(24) > 22050)
  assert.equal(changed.readUInt32LE(28), changed.readUInt32LE(24) * 2)
  assert.deepEqual(changed.subarray(44), wav.subarray(44))
  assert.throws(() => p.pitchWav(Buffer.from('not audio'), 0), /Audio/)
})

test('Immagini LM Studio usano content multimodale e non il campo Ollama images', async () => {
  let payload
  const m = load('src/main/model.ts', {
    require: (id) => (id === 'node:fs' ? { ...fs, existsSync: () => false } : undefined),
    fetch: async (url, init) => {
      if (url.endsWith('/api/tags')) return Response.json({ models: [] })
      if (url.endsWith('/models')) return Response.json({ data: [{ id: 'minicpm-v', type: 'vlm' }] })
      payload = JSON.parse(init.body)
      return new Response(
        'data: ' + JSON.stringify({ choices: [{ delta: { content: 'Rosso.' } }] }) + '\n\ndata: [DONE]\n'
      )
    }
  })
  const result = await m.runModel(
    { text: 'Colore?', images: ['aW1hZ2U='], context: [] },
    () => {},
    () => {}
  )
  assert.equal(result.routing.provider, 'openai-compatible')
  assert.equal(payload.messages.at(-1).images, undefined)
  assert.equal(payload.messages.at(-1).content[1].type, 'image_url')
  assert.match(payload.messages.at(-1).content[1].image_url.url, /^data:image\/png;base64,/)
  m.closeModel()
})

test('Download Piper rifiuta componenti, hash e file troncati e pulisce lo staging', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-piper-download-'))
  const previous = process.env.IRIS_VOICE_DIR
  process.env.IRIS_VOICE_DIR = root
  try {
    const p = load('src/main/piper.ts', {
      fetch: async () => new Response('truncated')
    })
    await assert.rejects(p.installPiper({ component: '../runtime' }), /non riconosciuto/)
    await assert.rejects(p.installPiper({ component: 'runtime', sha256: 'bad' }), /SHA-256/)
    await assert.rejects(p.installPiper({ component: 'runtime' }), /Dimensione/)
    await assert.rejects(p.installPiper({ component: 'it_IT-paola-medium' }), /Dimensione/)
    assert.deepEqual(fs.readdirSync(root), [])
    assert.equal(p.piperStatus().busy, false)
  } finally {
    if (previous === undefined) delete process.env.IRIS_VOICE_DIR
    else process.env.IRIS_VOICE_DIR = previous
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('Configurazione Piper persiste voce, velocità e tono anche negli aggiornamenti parziali', async () => {
  const t = load('src/main/tts.ts')
  const first = await t.updateVoiceConfig(t.voiceDefaults(), {piper:{voice:'it_IT-riccardo-x_low',speed:1.2,pitch:2}}, {})
  const second = await t.updateVoiceConfig(first, {piper:{speed:0.9}}, {})
  assert.deepEqual(t.publicVoiceConfig(t.readVoiceConfig(JSON.parse(JSON.stringify(second)))).piper,
    {voice:'it_IT-riccardo-x_low',speed:0.9,pitch:2})
})

test('ZIP Piper: estrazione reale, percorsi esterni e link simbolici rifiutati', async () => {
  const {extractPiper} = load('src/main/piper.ts')
  const {crc32} = require('node:zlib')
  function zip(name, symbolic = false) {
    const n=Buffer.from(name), data=Buffer.from('fixture'), crc=crc32(data)
    const local=Buffer.alloc(30), central=Buffer.alloc(46), end=Buffer.alloc(22)
    local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14)
    local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(n.length,26)
    central.writeUInt32LE(0x02014b50);central.writeUInt16LE(0x0314,4);central.writeUInt16LE(20,6)
    central.writeUInt32LE(crc,16);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(n.length,28)
    if(symbolic) central.writeUInt32LE(0xa0000000,38)
    end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10)
    end.writeUInt32LE(central.length+n.length,12);end.writeUInt32LE(local.length+n.length+data.length,16)
    return Buffer.concat([local,n,data,central,n,end])
  }
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-piper-zip-'))
  try {
    await extractPiper(zip('piper/example.txt'),dir)
    assert.equal(fs.readFileSync(path.join(dir,'piper/example.txt'),'utf8'),'fixture')
    await assert.rejects(extractPiper(zip('../escape.txt'),dir))
    await assert.rejects(extractPiper(zip('piper/link',true),dir),/non consentito/)
  } finally {fs.rmSync(dir,{recursive:true,force:true})}
})

test('La continuazione dopo uno strumento mantiene modalità, identità e modello effettivo', async () => {
  const sent=[]
  const m=load('src/main/model.ts',{
    require:id=>id==='node:fs'?{...fs,existsSync:()=>false}:undefined,
    fetch:async(url,init)=>{
      if(url.endsWith('/api/tags'))return Response.json({models:[{name:'qwen3:8b'}]})
      if(url.endsWith('/api/show'))return Response.json({})
      if(url.endsWith('/models'))return Response.json({data:[]})
      sent.push(JSON.parse(init.body))
      const message=sent.length===1?{tool_calls:[{function:{name:'pc_info',arguments:{}}}]}:{content:'Stato ricevuto.'}
      return new Response(JSON.stringify({message})+'\n')
    }
  })
  const result=await m.runModel({text:'Leggi lo stato',voice:true,context:[],availableTools:[{name:'pc_info',description:'Stato PC',schema:{type:'object',properties:{}}}]},()=>{},async()=>({status:'ok',result:'operativo'}))
  assert.equal(sent.length,2)
  for(const payload of sent){assert.match(payload.messages[0].content,/MODALITÀ VOCE CONTINUA/);assert.match(payload.messages[0].content,/JARVIS/);assert.equal(payload.model,result.routing.model)}
  m.closeModel()
})
