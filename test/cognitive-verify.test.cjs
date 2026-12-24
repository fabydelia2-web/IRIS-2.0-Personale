const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const { spawn, execFileSync } = require('node:child_process')
const { once } = require('node:events')
const Module = require('node:module')
const mod = new Module(path.resolve('dist/cognitive-test.cjs'))
mod.filename = mod.id
mod._compile(
  require('esbuild').buildSync({
    stdin: {
      resolveDir: process.cwd(),
      contents: ['pc-tools', 'tools', 'chat-tools', 'os-nervous-system', 'context-watcher']
        .map((name) => "export * from './src/main/" + name + "'")
        .join('\n')
    },
    bundle: true,
    platform: 'node',
    external: ['electron', 'koffi'],
    write: false
  }).outputFiles[0].text,
  mod.id
)
const { ToolRegistry, registerNerves, registerPcTools, bridge, parseCalls, cognitiveLoop } = mod.exports
const registry = new ToolRegistry()
registerNerves(registry, {})
registerPcTools(registry)
const tools = registry.list()
const run = (name, args) => registry.get(name).run(args, { signal: new AbortController().signal })
const python = (code) =>
  execFileSync('python', ['-B', '-c', code], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 12000
  })
const call = (name, args = {}) => JSON.stringify({ name, arguments: args })

test('pc_write confronta i byte, pc_delete rimuove anche file in sola lettura e rileva un blocco reale', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-verify-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'sample.txt')
  const content = 'città 🌍'
  const written = await run('pc_write', { path: file, content })
  assert.equal(written.verified, true)
  assert.equal(fs.readFileSync(file, 'utf8'), content)
  const lock = spawn(
    'python',
    [
      '-B',
      '-c',
      "import sys,win32file as w; h=w.CreateFile(sys.argv[1],w.GENERIC_READ,0,None,w.OPEN_EXISTING,0,None); print('ready',flush=True); input()",
      file
    ],
    { windowsHide: true }
  )
  const done = once(lock, 'exit')
  try {
    assert.equal(
      await Promise.race([once(lock.stdout, 'data').then(([x]) => String(x).trim()), done]),
      'ready'
    )
    const blocked = await run('pc_delete', { path: file })
    assert.equal(blocked.verified, false)
    assert.equal(blocked.deleted, false)
    assert.ok(blocked.after.exists && blocked.error && fs.existsSync(file))
  } finally {
    lock.stdin.end('\n')
    await done
  }
  fs.chmodSync(file, 0o444)
  const removed = await run('pc_delete', { path: file })
  assert.equal(removed.verified, true)
  assert.equal(removed.before.exists, true)
  assert.equal(removed.after.exists, false)
  assert.equal(fs.existsSync(file), false)
})

test('pc_delete non si fida di rmSync se il percorso resta presente', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-noop-'))
  try {
    const mock = t.mock.method(fs, 'rmSync', () => {})
    try {
      const result = await run('pc_delete', { path: dir, recursive: true })
      assert.equal(result.deleted, false)
      assert.equal(result.verified, false)
      assert.match(result.error, /presente/)
    } finally {
      mock.mock.restore()
    }
  } finally {
    fs.rmdirSync(dir)
  }
})

test('Qwen multi-JSON, escape, oggetti annidati, chiamate native e blocco non valido', () => {
  const text = 'a"}{\\b'
  const a = call('os_ui_type', { text })
  const b = call('bg_browse', { plan: { tasks: [{ query: 'prova' }] } })
  const fence = String.fromCharCode(96).repeat(3)
  for (const raw of [
    a + b,
    a + '\n' + b,
    fence + 'json\n' + a + '\n' + fence + '\n' + fence + 'json\n' + b + '\n' + fence
  ]) {
    const calls = parseCalls(raw, [], tools)
    assert.deepEqual(
      calls.map((x) => x.name),
      ['os_ui_type', 'bg_browse']
    )
    assert.equal(calls[0].args.text, text)
  }
  assert.equal(
    parseCalls(
      '',
      [a, b].map((x) => ({ function: JSON.parse(x) })),
      tools
    ).length,
    2
  )
  assert.throws(() => parseCalls(a + call('forged'), [], tools))
  assert.throws(() => parseCalls(a + '{', [], tools))
})

test('il ciclo verifica anche le chiamate successive, ritenta e scarta falsi successi', async () => {
  for (const recover of [false, true]) {
    const messages = [],
      seen = []
    const first = call('os_audio_mixer', { process: 'opera', level: 42 })
    const replies = [
      call('os_gpu_stats') + first,
      'Fatto',
      recover ? call('os_audio_mixer', { process: 'opera', delta: 2 }) : 'Fatto',
      'Confermato'
    ]
    const result = await cognitiveLoop(
      messages,
      tools,
      new AbortController().signal,
      async (name, args) => {
        seen.push(name)
        return {
          status: 'ok',
          result: {
            verified: !args.level,
            before: 40,
            after: args.delta ? 42 : 40
          }
        }
      },
      async () => ({ text: replies.shift(), toolCalls: [] })
    )
    assert.match(messages[1].content, /"verified":false.*"before":40.*"after":40/)
    assert.equal(seen.length, recover ? 3 : 2)
    assert.match(result.text, recover ? /^Confermato$/ : /Verifica non riuscita/)
  }
})

test('primary e secondary seguono MONITORINFOF_PRIMARY anche con DISPLAY2 principale', () => {
  python(`from scripts.os_bridge import monitor_for
m = [dict(Flags=0),dict(Flags=1)]
assert monitor_for(m,'primary') is m[1]
assert monitor_for(m,'secondary') is m[0]
assert monitor_for(m,1) is m[0]`)
  for (const monitor of ['primary', 'secondary', 1])
    assert.equal(
      parseCalls(call('os_window_control', { monitor }), [], tools)[0].args.monitor,
      String(monitor)
    )
})

test('bg_browse legge body e link con selettore inesistente', async (t) => {
  const server = http.createServer((req, res) =>
    res.end('<article>IRIS    prova</article><a href="/abc">Link</a>')
  )
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const [page] = await bridge(
    'bg_browse',
    {
      url,
      steps: [{ action: 'extract', selector: 'div.product-description' }]
    },
    undefined,
    11000
  )
  assert.equal(page.verified, true, page.error)
  assert.match(page.text, /IRIS prova/)
  assert.equal(page.links[0].url, url + '/abc')
})

test('os_gpu_stats seleziona RTX 5070 fra più GPU e rileva telemetria mancante', () => {
  python(`from scripts.os_bridge import run
from unittest.mock import patch
with patch('subprocess.check_output',return_value=b'Other, 1, 2, 3, 4\\nNVIDIA RTX 5070, 20, 52, 2000, 12227'):
 d=run('os_gpu_stats',{})
 assert d['verified'] and [d[k] for k in ('temperature','vram','total','utilization')]==[52,2000,12227,20]
with patch('subprocess.check_output',side_effect=OSError()):
 d=run('os_gpu_stats',{})
 assert not d['verified'] and 'cpu' in d and 'ram' in d`)
})
test('una conferma sospende il batch e restituisce al modello la verifica prima della risposta', async () => {
  const messages = [],
    seen = []
  const replies = [call('pc_delete', { path: 'C:\\IRIS\\f.txt' }) + call('os_gpu_stats'), 'Confermato']
  const pending = await cognitiveLoop(
    messages,
    tools,
    new AbortController().signal,
    async (name) => {
      seen.push(name)
      return name === 'pc_delete'
        ? { status: 'approval_required', approvalId: 'id' }
        : { status: 'ok', result: { verified: true } }
    },
    async () => ({ text: replies.shift() })
  )
  assert.equal(pending.action.approvalId, 'id')
  assert.deepEqual(seen, ['pc_delete'])
  const result = await pending.resume({
    status: 'ok',
    result: { verified: true, after: { exists: false } }
  })
  assert.deepEqual(seen, ['pc_delete', 'os_gpu_stats'])
  assert.match(messages[0].content, /"exists":false/)
  assert.equal(result.text, 'Confermato')
})

test('Edit e RichEdit Win32 nascosti rileggono testo Unicode multilinea', () => {
  python(String.raw`import win32gui as g, win32con as c, ctypes
from scripts.os_bridge import type_control
from types import SimpleNamespace
msft=ctypes.WinDLL('Msftedit.dll')
h=g.CreateWindow('Static','',0,0,0,200,200,0,0,0,None)
try:
 for name in ['Edit','RICHEDIT50W']:
  child=g.CreateWindow(name,'',c.WS_CHILD|c.ES_MULTILINE,0,0,180,180,h,0,0,None)
  result=type_control(h,'test \u00e0\n\U0001f30d',SimpleNamespace(NativeWindowHandle=child))
  assert result['verified'],result
finally:
 g.DestroyWindow(h)`)
})

test('audio opera senza suffisso, livello riletto e volume rimasto invariato', () => {
  python(`from unittest.mock import patch, Mock
from scripts.os_bridge import audio
from pycaw.pycaw import AudioUtilities
s=Mock()
s.Process.name.return_value='Opera.exe'
v=s.SimpleAudioVolume
with patch.object(AudioUtilities,'GetAllSessions',return_value=[s]):
 for final in (.5,.2):
  v.GetMasterVolume.side_effect=[.2,final]
  r=audio(dict(process='opera',level=50))
  v.SetMasterVolume.assert_called_with(.5,None)
  assert r['verified']==(final==.5)
  assert r['before']==[20] and r['after']==[final*100]`)
})

test('clipboard legge il testo dal processo Electron', () => {
  const original = mod.require
  try {
    mod.require = (name) =>
      name === 'electron' ? { clipboard: { readText: () => 'appunti di prova' } } : original.call(mod, name)
    assert.equal(mod.exports.readClipboard(), 'appunti di prova')
  } finally {
    mod.require = original
  }
})
