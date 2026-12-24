const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const Module = require('node:module')
const { execFileSync } = require('node:child_process')
const esbuild = require('esbuild')

const code = esbuild.buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      'pc-tools',
      'permissions',
      'tools',
      'vision',
      'cognitive',
      'os-nervous-system',
      'brain-router',
      'telegram-bridge'
    ]
      .map((name) => "export * from './src/main/" + name + "'")
      .join('\n')
  },
  bundle: true,
  platform: 'node',
  external: ['electron', 'koffi'],
  write: false
}).outputFiles[0].text
const m = { exports: {} }
new Function('module', 'require', 'globalThis', code)(
  m,
  (n) => (n === 'electron' ? {} : n === 'koffi' ? {} : require(n)),
  { fetch: () => assert.fail('Rete inattesa') }
)
const api = m.exports
const python = (source) =>
  execFileSync('python', ['-B', '-c', source], { windowsHide: true, encoding: 'utf8', timeout: 12000 })
const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-demone-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

function renderer() {
  const output = esbuild.buildSync({
    entryPoints: ['src/renderer/src/services/Iris-voice-ai.ts'],
    format: 'cjs',
    platform: 'node',
    bundle: true,
    write: false
  })
  const mod = new Module(path.resolve('src/renderer/src/services/Iris-voice-ai.ts'))
  mod._compile(output.outputFiles[0].text, path.resolve('src/renderer/src/services/Iris-voice-ai.ts'))
  return mod.exports
}

test('Il renderer non salta più il cervello AI: anche ora, app e follow-up passano da begin-chat', async () => {
  const { IrisPersonalService } = renderer()
  const calls = []
  global.window = {
    electron: {
      ipcRenderer: {
        invoke: async (channel, payload) => {
          calls.push([channel, payload])
          return true
        }
      }
    },
    iris: {
      invoke: async (channel, payload) => {
        calls.push([channel, payload])
        return { text: 'Risposta dal cervello AI per: ' + payload.text, source: 'AI' }
      }
    }
  }
  try {
    const service = new IrisPersonalService({})
    const answer = await service.turn('Che ore sono?')
    assert.equal(answer.text, 'Risposta dal cervello AI per: Che ore sono?')
    const opened = await service.turn('Apri la calcolatrice')
    assert.equal(opened.action, undefined)
    assert.equal(opened.text, 'Risposta dal cervello AI per: Apri la calcolatrice')
    const followup = await service.turn('altri')
    assert.equal(followup.text, 'Risposta dal cervello AI per: altri')
    const chats = calls.filter(([channel]) => channel === 'begin-chat').map(([, payload]) => payload)
    assert.equal(chats.length, 3)
    assert.deepEqual(chats.map((x) => x.text), ['Che ore sono?', 'Apri la calcolatrice', 'altri'])
    assert.ok(chats.every((x) => x.source === 'PC' && x.attachment === false && x.voice === false))
  } finally {
    delete global.window
  }
})

test('Avvia routine esplicita segue il flusso di conferma senza passare dal modello', async () => {
  const { IrisPersonalService, describe } = renderer()
  const calls = []
  global.window = {
    electron: {
      ipcRenderer: {
        invoke: async (channel, payload) => {
          calls.push([channel, payload])
          return true
        }
      }
    },
    iris: {
      invoke: async (channel, payload) => {
        calls.push([channel, payload])
        return { text: 'Risposta dal cervello AI' }
      }
    }
  }
  try {
    const service = new IrisPersonalService({})
    const answer = await service.turn('Ehi IRIS, avvia la routine Pausa.')
    assert.deepEqual(answer.action, ['routine', 'Pausa'])
    assert.equal(describe(answer.action), 'Esegui la routine «Pausa»')
    assert.equal(calls.filter(([channel]) => channel === 'begin-chat').length, 0)
    const prose = await service.turn('La routine di oggi è studiare')
    assert.equal(prose.action, undefined)
    assert.equal(prose.text, 'Risposta dal cervello AI')
    assert.equal((await service.turn('Che ore sono?')).action, undefined)
  } finally {
    delete global.window
  }
})

test('Steam: legge libraryfolders.vdf e trova eseguibili nelle librerie reali', async (t) => {
  const root = temp(t)
  const steam = path.join(root, 'Steam')
  const library = path.join(root, 'Libreria Steam')
  const gameDir = path.join(library, 'steamapps', 'common', 'Gioco Prova')
  fs.mkdirSync(gameDir, { recursive: true })
  const exe = path.join(gameDir, 'GiocoProva.exe')
  fs.writeFileSync(exe, '')
  fs.mkdirSync(path.join(steam, 'steamapps'), { recursive: true })
  const vdf = [
    '"libraryfolders"',
    '{',
    '  "0"',
    '  {',
    '    "path" "' + steam.replaceAll('\\', '\\\\') + '"',
    '  }',
    '  "1"',
    '  {',
    '    "path" "' + library.replaceAll('\\', '\\\\') + '"',
    '  }',
    '}'
  ].join('\n')
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), vdf)
  const norm = (value) => path.win32.normalize(value).replace(/\\+$/, '')
  assert.deepEqual(api.steamLibrariesFromVdf(vdf), [norm(steam), norm(library)])

  const calls = []
  const result = await api.searchFiles(
    { path: os.homedir(), query: 'giocoprova.exe' },
    new AbortController().signal,
    false,
    async (file) => {
      calls.push(path.basename(file).toLowerCase())
      return { code: 1, stdout: '', stderr: 'indice non attivo' }
    },
    { drives: [root], shortcutDirs: [] }
  )
  assert.equal(result.engine, 'Percorsi standard')
  assert.ok(result.results.some((item) => item.toLowerCase() === exe.toLowerCase()))
  assert.deepEqual(calls, ['es.exe'])
})

test('pc_terminal supporta PowerShell UTF-8, Python e cartella di lavoro con spazi', async (t) => {
  const root = temp(t)
  const work = path.join(root, 'Cartella con spazi')
  fs.mkdirSync(work, { recursive: true })
  const calls = []
  const registry = new api.ToolRegistry()
  api.registerPcTools(registry, {
    runner: async (file, args, opts) => {
      calls.push({ file, args, opts })
      return { code: 0, stdout: 'ok', stderr: '' }
    }
  })
  const gateway = new api.ToolGateway(registry, { allowedRoots: [root], sourceRoot: root })
  const ps = await gateway.execute(
    'pc_terminal',
    { command: "Write-Output 'ciao IRIS'", cwd: work },
    { autonomy: true }
  )
  assert.equal(ps.status, 'ok', ps.error)
  assert.match(path.basename(calls[0].file), /powershell/i)
  assert.ok(calls[0].args.includes('-NoLogo') && calls[0].args.includes('-Command'))
  assert.match(calls[0].args.at(-1), /OutputEncoding.*UTF8/)
  assert.match(calls[0].args.at(-1), /Write-Output 'ciao IRIS'/)
  assert.equal(calls[0].opts.cwd, work)

  const py = await gateway.execute(
    'pc_terminal',
    { command: 'print("ciao da Python")', shell: 'python', cwd: work },
    { autonomy: true }
  )
  assert.equal(py.status, 'ok', py.error)
  assert.match(path.basename(calls[1].file), /python/i)
  assert.deepEqual(calls[1].args, ['-X', 'utf8', '-c', 'print("ciao da Python")'])
  assert.equal(calls[1].opts.cwd, work)
})

test('pc_registry_search è in sola lettura, usa variabili d’ambiente e non interpola la query', async () => {
  assert.equal(api.assessRequest({ tool: 'pc_registry_search', args: { query: 'Steam' } }).risk, 'ordinary')
  for (const tool of ['save_note', 'read_notes', 'schedule_reminder', 'open_map'])
    assert.equal(api.assessRequest({ tool, args: {} }).risk, 'ordinary')
  assert.match(api.assessTerminal('reg add HKCU\\Software\\Test /v a /d b').categories.join(' '), /registry/)
  const seen = []
  const registry = new api.ToolRegistry()
  api.registerPcTools(registry, {
    runner: async (file, args, opts) => {
      seen.push({ file, args, opts })
      return {
        code: 0,
        stdout: JSON.stringify([
          { path: 'HKLM\\SOFTWARE\\Valve\\Steam', value: 'SteamExe', data: 'C:\\Steam\\steam.exe' }
        ]),
        stderr: ''
      }
    }
  })
  const gateway = new api.ToolGateway(registry)
  const out = await gateway.execute('pc_registry_search', {
    query: 'Steam',
    root: 'HKLM',
    key: 'SOFTWARE\\Valve'
  })
  assert.equal(out.status, 'ok', out.error)
  assert.equal(out.result.count, 1)
  assert.match(out.result.results[0].path, /Valve\\Steam/)
  const script = seen[0].args.at(-1)
  assert.match(script, /\$env:IRIS_REG_QUERY/)
  assert.match(script, /Get-ItemProperty/)
  assert.doesNotMatch(script, /Steam/)
  assert.equal(seen[0].opts.env.IRIS_REG_QUERY, 'Steam')
  assert.equal(seen[0].opts.env.IRIS_REG_ROOT, 'HKLM:')
  assert.equal(seen[0].opts.env.IRIS_REG_KEY, 'SOFTWARE\\Valve')
})

test('Multi-monitor: Odyssey G5 e monitor principale sono distinti dal secondario', async () => {
  python(`
from scripts.os_bridge import monitor_for
m=[dict(Device='DISPLAY1',IsPrimary=False,model='SAM0000'),dict(Device='DISPLAY2',IsPrimary=True,model='Odyssey G5')]
assert monitor_for(m,'Odyssey G5')['Device']=='DISPLAY2'
assert monitor_for(m,'monitor principale')['Device']=='DISPLAY2'
assert monitor_for(m,'primario')['Device']=='DISPLAY2'
assert monitor_for(m,'schermo secondario')['Device']=='DISPLAY1'
`)
  const registry = new api.ToolRegistry()
  api.registerNerves(registry, {}, async (_, args) => args)
  const gateway = new api.ToolGateway(registry, {}, undefined, () => true)
  const primary = await gateway.execute(
    'os_window_control',
    { action: 'move', monitor: 2 },
    { userText: 'Sposta la finestra sull’Odyssey G5' }
  )
  assert.equal(primary.result.monitor, 'primary')
  const secondary = await gateway.execute(
    'os_window_control',
    { action: 'move', monitor: 'primary' },
    { userText: 'Sposta la finestra sul monitor secondario' }
  )
  assert.equal(secondary.result.monitor, 'secondary')
})

test('Visione: in tray o ridotta a icona non acquisisce frame, riparte quando torna visibile', async () => {
  let paused = true,
    activeCalls = 0,
    captures = 0
  const vision = new api.VisionService({
    capture: async () => {
      captures++
      return { image: 'frame', signature: [1, 2, 3] }
    },
    activeWindow: async () => {
      activeCalls++
      return { title: 'Editor', process: 'notepad.exe' }
    },
    ocr: async () => 'testo',
    paused: () => paused,
    intervalMs: 8
  })
  vision.start()
  await new Promise((resolve) => setTimeout(resolve, 35))
  assert.equal(activeCalls, 0)
  assert.equal(captures, 0)
  paused = false
  await new Promise((resolve) => setTimeout(resolve, 45))
  vision.stop()
  assert.ok(activeCalls > 0)
  assert.ok(captures > 0)
})

test('Telegram usa tutti gli strumenti operativi (browser e OCR inclusi) escludendo auto-sviluppo', async () => {
  const registry = new api.ToolRegistry()
  for (const name of ['pc_search', 'bg_browse', 'ocr_screen', 'os_window_control', 'selfdev_improve']) {
    registry.register({
      name,
      agent: 'PC Agent',
      category: 'system',
      description: name,
      params: {},
      run: async () => ({ verified: true })
    })
  }
  const gateway = new api.ToolGateway(registry)
  let names = []
  const chat = api.telegramChat({
    gateway,
    confirm: async () => {},
    thread: () => [],
    record: () => () => {},
    legacy: async (_text, tools) => {
      names = tools.map((tool) => tool.name)
      return { text: 'Fatto' }
    }
  })
  assert.equal(await chat('ciao', new AbortController().signal), 'Fatto')
  assert.ok(names.includes('pc_search'))
  assert.ok(names.includes('bg_browse'))
  assert.ok(names.includes('ocr_screen'))
  assert.ok(!names.includes('selfdev_improve'))
  assert.equal(api.parseTelegram('mandami uno screenshot nitido').command, 'screen')
  assert.equal(api.parseTelegram('fammi una schermata chiara').command, 'screen')
  assert.equal(api.parseTelegram('come faccio uno screenshot?').command, 'chat')
})

test('Mistral, Cerebras e SambaNova hanno modelli di riserva reali quando il modello configurato manca', async () => {
  const seen = []
  const pool = new api.BrainPool(
    async () => 'key',
    async (_url, init) => {
      const body = JSON.parse(init.body)
      seen.push(body.model)
      if (body.model === 'old-model') return new Response('', { status: 404 })
      return Response.json({ choices: [{ message: { content: 'OK' } }] })
    }
  )
  const cfg = api.brainConfig({
    mode: 'free',
    providers: [{ id: 'mistral', enabled: true, model: 'old-model', encrypted: 'cipher' }]
  })
  const result = await pool.turn(cfg, () => {})([{ role: 'user', content: 'ciao' }], [], new AbortController().signal)
  assert.equal(result.text, 'OK')
  assert.equal(seen[0], 'old-model')
  assert.ok(seen.length >= 2 && seen[1] !== 'old-model')
})
