const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const Module = require('node:module')
const mod = new Module(path.resolve('dist/living-test.cjs'))
mod.filename = mod.id
mod._compile(
  require('esbuild').buildSync({
    stdin: {
      resolveDir: process.cwd(),
      contents: [
        'selfdev',
        'pc-tools',
        'tools',
        'chat-tools',
        'os-nervous-system',
        'context-watcher',
        'living-memory',
        'permissions'
      ]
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
const { ToolRegistry, registerNerves, registerPcTools, cognitiveLoop } = mod.exports
const registry = new ToolRegistry()
registerNerves(registry, {})
registerPcTools(registry)
const python = (code) =>
  execFileSync('python', ['-B', '-c', code], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 12000
  })
const call = (name, args = {}) => JSON.stringify({ name, arguments: args })

const { LivingMemory, Watchers, ToolGateway, assessRequest } = mod.exports
const temp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-living-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('os_recycle_bin conta senza modificare e verifica Shell, fallback e mancato svuotamento', async () => {
  assert.ok(registry.get('os_recycle_bin'))
  assert.equal(assessRequest({ tool: 'os_recycle_bin', args: { action: 'empty' } }).risk, 'confirm')
  python(`
from scripts.os_bridge import recycle_bin
class Shell:
    items = 4
    calls = 0
    def SHQueryRecycleBinW(self, root, ptr):
        ptr._obj.items = self.items
        return 0
    def SHEmptyRecycleBinW(self, hwnd, root, flags):
        assert hwnd is root is None and flags == 7
        self.calls += 1
        self.items = self.remaining
        return 0
s=Shell()
assert recycle_bin('count',s)['count']==4 and not s.calls
s.remaining=2
assert not recycle_bin('empty',s,lambda *a,**kw:None)['verified']
def fallback(cmd, **kw):
    assert cmd==['nircmd.exe','emptybin']
    s.items=0
assert recycle_bin('empty',s,fallback)['after']==0
s.items=4
s.remaining=0
assert recycle_bin('empty',s,lambda *a,**kw:1/0)['verified']
`)
})

test('IsPrimary false e secondo monitor prevalgono su DISPLAY2 principale', async () => {
  python(`
from scripts.os_bridge import monitor_for
m=[dict(Device='DISPLAY1',IsPrimary=False),dict(Device='DISPLAY2',IsPrimary=True)]
assert monitor_for(m,'secondary')['Device']=='DISPLAY1'
assert monitor_for(m,'secondo monitor') is m[0]
assert monitor_for(m,2) is m[1]
`)
  const r = new ToolRegistry()
  registerNerves(r, {}, async (_, a) => a)
  const gw = new ToolGateway(r, {}, undefined, () => true)
  const o = await gw.execute(
    'os_window_control',
    { action: 'move', monitor: 2 },
    { userText: 'Sposta sul secondo monitor' }
  )
  assert.equal(o.result.monitor, 'secondary')
})

test('Autonomia Totale estende le unità solo dal main e verifica file temporanei', async (t) => {
  for (const tool of [
    'pc_read',
    'pc_write',
    'pc_delete',
    'pc_list',
    'pc_search',
    'pc_mkdir',
    'pc_move',
    'pc_copy'
  ]) {
    const req = { tool, args: { path: 'D:\\Windows\\test.txt', destination: 'E:\\file.txt' } }
    assert.equal(assessRequest(req, { autonomous: true, allowedRoots: [] }).risk, 'ordinary')
    assert.equal(assessRequest(req, {}).risk, 'blocked')
  }
  const r = new ToolRegistry()
  registerPcTools(r, { runner: async () => ({ code: -1, stdout: '', stderr: 'assente' }) })
  const gw = new ToolGateway(r, { allowedRoots: [] }, undefined, () => true)
  const dir = path.join(temp(t), 'progetto')
  const file = path.join(dir, 'a.txt')
  const go = async (name, args) => {
    const out = await gw.execute(name, args, { fromModel: true })
    assert.equal(out.status, 'ok', out.error)
    assert.notEqual(out.result.verified, false)
    return out.result
  }
  await go('pc_mkdir', { path: dir })
  await go('pc_write', { path: file, content: 'test' })
  await go('pc_copy', { path: file, destination: file + '2' })
  await go('pc_move', { path: file + '2', destination: file + '3' })
  assert.equal((await go('pc_search', { path: dir, query: 'a.txt' })).count, 2)
  fs.chmodSync(file, 0o444)
  await go('pc_delete', { path: dir })
  assert.ok(!fs.existsSync(dir))
})

test('Everything riceve la query e restituisce percorsi di più unità', async () => {
  const result = await mod.exports.searchFiles(
    { query: 'iris' },
    new AbortController().signal,
    true,
    async (file, args) => {
      assert.equal(file, 'es.exe')
      assert.ok(args.includes('iris'))
      return { code: 0, stdout: 'C:\\iris.txt\r\nD:\\iris.pdf\r\n', stderr: '' }
    }
  )
  assert.equal(result.engine, 'Everything')
  assert.equal(result.count, 2)
})

test('living-memory ricorda frequenze, preferenze, monitor e scarta insuccessi', async (t) => {
  const f = path.join(temp(t), 'living-memory.json')
  const m = new LivingMemory(f)
  m.learnPreference('Preferisco lo schermo grande')
  assert.equal(m.recall('grande')[0].kind, 'preferenza')
  for (let i = 0; i < 2; i++) m.observe('pc_read', { path: 'D:\\stampa\\parte.txt' }, { content: 'segreto' })
  m.observe('pc_delete', { path: 'D:\\segreto\\file' }, { verified: false })
  m.observe('os_window_control', { monitor: 'secondary', action: 'move' }, { verified: true })
  const r = new ToolRegistry()
  m.register(r)
  const manage = (a) => r.get('memory_manage').run(a, {})
  const { fact } = await manage({ action: 'add', text: 'Preferisco Odyssey G5' })
  const saved = new LivingMemory(f).recall('Odyssey')
  assert.equal(saved[0].id, fact.id)
  assert.equal(saved.find((x) => x.kind === 'cartella').uses, 2)
  assert.ok(saved.some((x) => x.text.includes('secondary')))
  assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /segreto/)
  await manage({ action: 'delete', id: fact.id })
  assert.ok(!new LivingMemory(f).recall().some((x) => x.id === fact.id))
})

test('Heartbeat ogni 60s senza regole, soglie, deduplica e reinserimento SD', async (t) => {
  const events = []
  const data = {
    gpu: 'NVIDIA RTX 5070',
    temperature: 83,
    total: 100,
    vram: 95,
    ram: 92,
    drives: ['F:'],
    hung: []
  }
  const w = new Watchers(
    path.join(temp(t), 'watch.json'),
    (...a) => events.push(a),
    () => {},
    async (_, a) => {
      assert.equal(a.heartbeat, true)
      return data
    }
  )
  t.mock.timers.enable({ apis: ['setInterval'] })
  w.start()
  await new Promise(setImmediate)
  assert.equal(events.length, 0)
  Object.assign(data, {
    temperature: 84,
    vram: 96,
    ram: 93,
    drives: ['G:'],
    hung: [{ process: 'app', pid: 42 }]
  })
  t.mock.timers.tick(60000)
  await new Promise(setImmediate)
  await w.heartbeat()
  assert.equal(events.length, 1)
  for (const word of ['83', 'VRAM', 'RAM oltre il 92', 'G:', 'app']) assert.ok(events[0][0].includes(word))
  assert.equal(events[0][1], true)
  data.drives = []
  await w.heartbeat()
  data.drives = ['G:']
  await w.heartbeat()
  assert.equal(events.length, 2)
  w.stop()
})

test('HUD riceve una frase dal modello dopo un dump live_context', async () => {
  const answers = ['{"live_context":{"windows":[]}}', 'Il PC è in funzione.']
  const result = await cognitiveLoop(
    [],
    [],
    new AbortController().signal,
    async () => assert.fail(),
    async () => ({ text: answers.shift() })
  )
  assert.equal(result.text, 'Il PC è in funzione.')
  const output = {}
  let receive
  const el = { style: {}, classList: { toggle() {} } }
  require('node:vm').runInNewContext(fs.readFileSync('src/renderer/hud.js', 'utf8'), {
    document: { querySelector: (s) => (s === 'output' ? output : el), getElementById: () => el },
    ResizeObserver: class {
      observe() {}
    },
    window: { hud: { subscribe: (fn) => (receive = fn) } }
  })
  receive({ type: 'response', text: '{"live_context":{"clipboard":"segreto"},"answer":"Fatto."}' })
  assert.equal(output.textContent, 'Fatto.')
  receive({ type: 'response', text: '{"live_context":{"clipboard":"segreto"}}' })
  assert.doesNotMatch(output.textContent, /segreto|live_context/)
})

test('Chromium italiano riconosce una challenge e legge i risultati DuckDuckGo senza rete', () => {
  python(`
import asyncio
from scripts.os_bridge import browse
from playwright.async_api import Page
async def navigate(page,url,**kw):
    if 'duckduckgo.com' in url:
        await page.set_content('<div class="result"><a class="result__a" href="https://example.com/">Titolo</a><p class="result__snippet">Dettaglio</p></div>')
    else:
        await page.set_content('<title>Just a moment</title><body>Verify you are human</body>')
        assert await page.evaluate("navigator.language === 'it-IT' && navigator.userAgent.includes('Windows NT 10.0')")
Page.goto=navigate
res=asyncio.run(browse(dict(url='https://example.org/product')))[0]
assert res.get('fallback')=='DuckDuckGo',res
assert res['results']==[dict(title='Titolo',url='https://example.com/',snippet='Dettaglio')]
`)
})

test('Cestino: la richiesta corrente prevale su empty, anche in autonomia e dopo approvazione', async () => {
  const local = new ToolRegistry()
  registerNerves(local, {}, async (_, args) => args)
  const gateway = new ToolGateway(local, {}, Date.now, () => true)
  const ask = (userText) => gateway.execute('os_recycle_bin', { action: 'empty' }, { userText, fromModel: true })
  for (const text of [undefined, 'Quanti elementi ci sono nel cestino?', 'Non svuotare il cestino',
    'Come svuotare il cestino?', 'Ricordami di svuotare il cestino', 'Pulisci il desktop e conta gli elementi del cestino']) {
    assert.equal((await ask(text)).result.action, 'count')
  }
  for (const text of ['Svuota il cestino', 'Iris, per favore svuota il cestino ora!', 'Puoi svuotare il cestino?', 'Pulisci il cestino', 'Elimina tutto dal cestino'])
    assert.equal((await ask(text)).result.action, 'empty')
  const normal = new ToolGateway(local)
  const pending = await normal.execute('os_recycle_bin', { action: 'empty' }, { userText: 'Svuota il cestino' })
  assert.equal(pending.status, 'approval_required')
  assert.equal((await normal.runApproved(pending.approvalId)).result.action, 'empty')
})

test('GPU e scrittura in Blocco Note escludono il mixer anche se il modello lo chiama', async () => {
  const local = new ToolRegistry()
  registerNerves(local, {}, async (name) => name)
  const gateway = new ToolGateway(local)
  const choices = (text) => mod.exports.desktopToolsFor(local.list(), text).map(t => t.name)
    .filter(n => ['os_gpu_stats', 'os_ui_type', 'os_audio_mixer'].includes(n))
  for (const [userText, tool] of [
    ['Temperatura e VRAM della RTX 5070?', 'os_gpu_stats'],
    ['Utilizzo CPU e RAM', 'os_gpu_stats'],
    ['Scrivi in Blocco Note il testo volume audio', 'os_ui_type']
  ]) {
    assert.deepEqual(choices(userText), [tool])
    assert.equal((await gateway.execute('os_audio_mixer', { level: 0 }, { userText, fromModel: true })).status, 'blocked')
  }
  assert.deepEqual(choices('Metti in muto il volume di Opera'), ['os_audio_mixer'])
})

test('bg_browse e bg_web_task: Chromium su 404, 403 e body vuoto passa da HTML a Lite', () => {
  python(String.raw`
import asyncio
from scripts.os_bridge import run
from playwright.async_api import Page
from urllib.parse import urlsplit, parse_qs
original = Page.route
async def route(page, pattern, guard):
    async def serve(route):
        u = urlsplit(route.request.url)
        status, body = 200, ''
        if u.hostname == 'html.duckduckgo.com':
            status = 403
        elif u.hostname == 'lite.duckduckgo.com':
            q = parse_qs(u.query)['q'][0]
            body = '<table><tr><td><a class="result-link" href="https://found.test/a">'+q+'</a></td></tr><tr><td class="result-snippet">Dettaglio</td></tr></table>'
        elif u.path != '/empty':
            status, body = int(u.path.split('/')[1]), 'Errore HTTP'
        else:
            body = '<title>Solo titolo</title>'
        await route.fulfill(status=status,content_type='text/html',body=body)
    await original(page,pattern,serve)
Page.route=route
a=run('bg_browse',dict(url='https://example.test/404/video-rtx?token=privato'))[0]
assert a['originalStatus']==404 and a['verified'] and a['fallback']=='DuckDuckGo',a
assert a['results']==[dict(title='example.test 404 video rtx',url='https://found.test/a',snippet='Dettaglio')],a
b,c=run('bg_web_task',dict(tasks=[dict(url='https://example.test/403',query='ricerca',steps=[dict(action='click')]),dict(url='https://example.test/empty')]))
assert b['query']=='ricerca' and not b['verified'] and b['originalStatus']==403,b
assert c['fallback']=='DuckDuckGo' and c['verified'] and c['originalStatus']==200,c
`)
})

test('selfdev_improve: build e test Node reali, tre copie, diff, autorizzazione, backup e rollback', async (t) => {
  const root = temp(t), work = temp(t)
  const file = 'src/main/widget.js'
  const put = (name, value) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true })
    fs.writeFileSync(path.join(root, name), value)
  }
  put('package.json', '{}')
  put(file, 'module.exports = 0')
  put('src/preload.cjs', '// canali')
  put('src/renderer/widget.js', '// pannello')
  put('scripts/build.cjs', "if(require('../src/main/widget')===1)throw Error('build widget'); require('fs').writeFileSync('built',process.env.IRIS_ISOLATED_BUILD)")
  put('test/widget.test.cjs', "require('node:assert').equal(require('../src/main/widget'),3,'test widget')")
  const sd = new mod.exports.SelfDev({ projectRoot: root, workRoot: work })
  const local = new ToolRegistry()
  const requests = []
  sd.register(local, async raw => {
    const req = JSON.parse(raw)
    requests.push(req)
    return JSON.stringify({ edits: [{ path: file, before: 'exports = 0', after: 'exports = ' + req.attempt }] })
  })
  const gateway = new ToolGateway(local, {}, Date.now, () => true)
  const pending = await gateway.execute('selfdev_improve', { problem: 'Correggi widget' }, { fromModel: true })
  assert.equal(pending.status, 'approval_required')
  assert.equal(requests.length, 0)
  const result = await gateway.runApproved(pending.approvalId)
  assert.equal(result.result?.verified, true, JSON.stringify(result))
  assert.equal(requests.length, 3)
  assert.ok(requests[0].context.some(f => f.path === 'src/preload.cjs' && f.readonly))
  assert.ok(requests[0].context.some(f => f.path === 'src/renderer/widget.js'))
  assert.match(requests[1].feedback, /build widget/)
  assert.match(requests[2].feedback, /test widget/)
  const [ready, testsFailed, buildFailed] = sd.list()
  assert.equal(buildFailed.build.ok, false)
  assert.equal(testsFailed.tests.ok, false)
  assert.equal(new Set(sd.list().map(p => p.copyDir)).size, 3)
  assert.equal(fs.readFileSync(path.join(ready.copyDir, 'built'), 'utf8'), '1')
  assert.equal(fs.existsSync(path.join(root, 'built')), false)
  assert.match(ready.diff, /\+module.exports = 3/)
  const read = () => fs.readFileSync(path.join(root, file), 'utf8')
  assert.equal(read(), 'module.exports = 0')
  const install = await sd.apply(ready.id)
  assert.equal(read(), 'module.exports = 3')
  assert.equal(fs.readFileSync(path.join(install.backupDir, file), 'utf8'), 'module.exports = 0')
  await sd.rollback(ready.id)
  assert.equal(read(), 'module.exports = 0')
  for (const path of ['src/main/permissions.ts', 'src/main/./tools.ts', 'src/preload.cjs', 'src/main/SelfDev.ts'])
    await assert.rejects(sd.propose('x', [{ path, content: 'x' }]), /protetto/)
  await assert.rejects(sd.improve('x', async () => JSON.stringify({ edits: [
    { path: 'src/preload.cjs', before: 'canali', after: 'x' }
  ] })), /protetto/)
})

test('Il filo conserva 12 scambi ordinati indipendenti dalle preferenze e si cancella', t => {
  const file = path.join(temp(t),'living-memory.json')
  const living = new LivingMemory(file)
  living.remember('Blu')
  for (let i=0;i<15;i++) living.exchange(['PC','HUD','TG'][i%3],'Domanda '+i,'Risposta '+i)
  living.exchange('TG','password di prova','privata')
  const restored = new LivingMemory(file)
  assert.equal(restored.thread().length,12)
  assert.deepEqual(restored.thread(true).slice(-3),[
    '[PC] Domanda 12 → Risposta 12','[HUD] Domanda 13 → Risposta 13','[TG] Domanda 14 → Risposta 14'
  ])
  restored.exchange('PC','locale','riservato',true)
  assert.doesNotMatch(restored.thread(true).join(' '),/riservato/)
  restored.clearThread()
  assert.deepEqual(new LivingMemory(file).thread(),[])
  assert.deepEqual(restored.recall().map(r=>r.text),['Blu'])
})

test('18 azioni reali, terza firma consecutiva bloccata e sintesi senza strumenti', async () => {
  const tools = [{name:'pc_read',schema:{properties:{path:{type:'string'}}}}]
  for (const seq of [['a','a','b','a','a','a'],Array.from({length:20},(_,i)=>String(i))]) {
    const seen=[], messages=[]
    const result = await cognitiveLoop(messages,tools,new AbortController().signal,async (_,args)=>{
      seen.push(args.path)
      return {status:'ok',result:{verified:true}}
    },async final=>{
      if (final) {
        assert.match(messages.at(-1).content,/cosa resta/)
        return {text:'Ho letto i file disponibili.'}
      }
      return {text:call('pc_read',{path:seq[seen.length]})}
    })
    assert.deepEqual(seen,seq.slice(0,seq.length===6 ? 5 : 18))
    assert.equal(result.text,'Ho letto i file disponibili.')
  }
})

test('Worker OS, CAD e Chromium lazy, riuso, 60s dal termine, nessuno stop durante il lavoro', async t => {
  const children=[]
  const {PassThrough} = require('node:stream')
  const {EventEmitter} = require('node:events')
  t.mock.method(require('node:child_process'),'spawn',(_,args)=>{
    const child = Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),
      stderr:new PassThrough(),kind:args.at(-1)})
    children.push(child)
    return child
  })
  t.mock.timers.enable({apis:['setTimeout']})
  const {bridge} = mod.exports
  assert.equal(children.length,0)
  for (const [tool,kind] of [['os_window_control','os'],['cad_validate_build_plate','cad'],['bg_browse','web']]) {
    const first = bridge(tool,{},undefined,90000)
    const child = children.at(-1)
    assert.equal(child.kind,kind)
    child.stdout.write('{"result":1}\n')
    assert.equal(await first,1)
    t.mock.timers.tick(59999)
    const next = bridge(tool,{},undefined,90000)
    assert.equal(children.at(-1),child)
    t.mock.timers.tick(60001)
    assert.equal(child.stdin.writableEnded,false)
    child.stdout.write('{"result":2}\n')
    assert.equal(await next,2)
    t.mock.timers.tick(59999)
    assert.equal(child.stdin.writableEnded,false)
    t.mock.timers.tick(1)
    assert.equal(child.stdin.writableEnded,true)
    child.emit('close',0)
  }
  assert.equal(children.length,3)
})

test('Sphere arresta i frame in tray e su documento nascosto, riparte una sola volta', () => {
  const bundle = require('esbuild').buildSync({
    entryPoints:['src/renderer/src/components/Sphere.tsx'],bundle:true,platform:'node',
    external:['react'],write:false
  }).outputFiles[0].text
  const frames = new Map(), win = new EventTarget(), doc = new EventTarget()
  const canvas = {clientWidth:200,clientHeight:100,getContext:()=>({setTransform(){}})}
  let effect, id=0
  const react = {createElement(){},useRef:()=>({current:canvas}),useEffect:f=>{effect=f}}
  const api = {module:{exports:{}},require:()=>react,window:win,document:doc,devicePixelRatio:1,
    matchMedia:()=>({matches:false}),ResizeObserver:class {observe(){} disconnect(){}},
    requestAnimationFrame:f=>{frames.set(++id,f);return id},cancelAnimationFrame:i=>frames.delete(i)}
  require('node:vm').runInNewContext(bundle,api)
  api.module.exports.default({small:true})
  const cleanup = effect()
  assert.equal(frames.size,1)
  const late = frames.get(id)
  win.dispatchEvent(new Event('window:hidden'))
  late(0)
  assert.equal(frames.size,0)
  doc.hidden=true
  win.dispatchEvent(new Event('window:shown'))
  assert.equal(frames.size,0)
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  win.dispatchEvent(new Event('window:shown'))
  assert.equal(frames.size,1)
  doc.hidden=true
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(frames.size,0)
  cleanup()
  doc.hidden=false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.equal(frames.size,0)
})

test('Ricerca ricorsiva anche autonoma senza directory pesanti, con limiti e annullamento', async (t) => {
  const dir = temp(t)
  for (const folder of [
    'Windows\\WinSxS',
    'Windows\\System32\\DriverStore',
    'Windows\\servicing',
    'node_modules',
    '.git',
    '$Recycle.Bin',
    'System Volume Information',
    'Windows\\Altri',
    'Users\\User',
    'Program Files'
  ]) {
    fs.mkdirSync(path.join(dir, folder), { recursive: true })
    fs.writeFileSync(path.join(dir, folder, 'cerca.txt'), '')
  }
  const search = mod.exports.searchFiles
  const runner = async () => ({ code: -1, stdout: '', stderr: 'assente' })
  const stop = new AbortController()
  const result = await search({ path: dir, query: 'cerca.txt' }, stop.signal, true, runner)
  assert.equal(result.engine, 'Scansione')
  assert.equal(result.count, 3)
  assert.match(result.results.at(-1), /Windows\\Altri/)
  assert.equal(
    (await search({ path: dir, query: 'cerca', maxResults: 1 }, stop.signal, true, runner)).count,
    1
  )
  stop.abort()
  await assert.rejects(search({ path: dir, query: 'cerca' }, stop.signal, true, runner), {
    name: 'AbortError'
  })
})

test('Everything rispetta radice, percorsi normalizzati, esclusioni, duplicati e tetto', async () => {
  const result = await mod.exports.searchFiles(
    { path: 'C:\\Progetti', query: 'test', maxResults: 2 },
    new AbortController().signal,
    true,
    async (_, args) => {
      assert.ok(args.includes('-path'))
      return {
        code: 0,
        stdout: [
          'C:\\Progetti\\..\\Test',
          'D:\\test',
          'C:\\Progetti\\.git\\test',
          'C:\\Progetti\\test1',
          'C:\\Progetti\\TEST1',
          'C:\\Progetti\\test2',
          'C:\\Progetti\\test3'
        ].join('\n')
      }
    }
  )
  assert.equal(result.count, 2)
  assert.ok(result.limited)
  assert.deepEqual(
    result.results.map((f) => f.toLowerCase()),
    ['c:\\progetti\\test1', 'c:\\progetti\\test2']
  )
})

test('Ricerca multi-disco dalla home utente con Everything offline, registro Steam e collegamenti .lnk', async (t) => {
  const root = temp(t)
  const driveD = path.join(root, 'drive-d')
  const driveE = path.join(root, 'drive-e')
  const steamD = path.join(driveD, 'Steam', 'steam.exe')
  const steamE = path.join(driveE, 'Games', 'steam.exe')
  for (const file of [steamD, steamE]) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, '')
  }
  const calls = []
  const multi = await mod.exports.searchFiles(
    { path: os.homedir(), query: 'steam.exe' },
    new AbortController().signal,
    false,
    async (file) => {
      calls.push(path.basename(file).toLowerCase())
      return path.basename(file).toLowerCase() === 'es.exe'
        ? { code: 1, stdout: '', stderr: 'Everything IPC non attivo' }
        : { code: 0, stdout: '', stderr: '' }
    },
    { drives: [driveD, driveE], shortcutDirs: [] }
  )
  assert.equal(multi.engine, 'Percorsi standard')
  assert.deepEqual(
    multi.results.map((x) => x.toLowerCase()).sort(),
    [steamD.toLowerCase(), steamE.toLowerCase()].sort()
  )
  assert.deepEqual(calls, ['es.exe'])

  const registryTarget = path.join(root, 'Installed', 'Custom Tool', 'tool.exe')
  fs.mkdirSync(path.dirname(registryTarget), { recursive: true })
  fs.writeFileSync(registryTarget, '')
  const scripts = []
  const registry = await mod.exports.searchFiles(
    { path: os.homedir(), query: 'tool.exe' },
    new AbortController().signal,
    false,
    async (file, args) => {
      if (path.basename(file).toLowerCase() === 'es.exe')
        return { code: 1, stdout: '', stderr: 'Everything IPC non attivo' }
      const script = Buffer.from(args.at(-1), 'base64').toString('utf16le')
      scripts.push(script)
      return { code: 0, stdout: registryTarget.replaceAll('\\', '/') + '\r\n', stderr: '' }
    },
    { drives: [driveD], shortcutDirs: [] }
  )
  assert.equal(registry.engine, 'Registro')
  assert.deepEqual(
    registry.results.map((x) => x.toLowerCase()),
    [registryTarget.toLowerCase()]
  )
  assert.equal(scripts.length, 1)
  for (const token of ['App Paths', 'Uninstall', 'SteamExe', 'SteamPath', 'Valve\\Steam'])
    assert.ok(scripts[0].includes(token), 'Registro mancante: ' + token)

  const shortcutTarget = path.join(root, 'CustomApps', 'custom-app.exe')
  fs.mkdirSync(path.dirname(shortcutTarget), { recursive: true })
  fs.writeFileSync(shortcutTarget, '')
  const shortcutDir = path.join(root, 'Menu Start')
  fs.mkdirSync(path.join(shortcutDir, 'Custom'), { recursive: true })
  const targetBuf = Buffer.from(shortcutTarget + '\0', 'latin1')
  const header = Buffer.alloc(76)
  header.writeUInt32LE(0x4c, 0)
  header.writeUInt32LE(0x02, 20)
  const info = Buffer.alloc(28 + targetBuf.length + 1)
  info.writeUInt32LE(info.length, 0)
  info.writeUInt32LE(0x1c, 4)
  info.writeUInt32LE(1, 8)
  info.writeUInt32LE(28, 16)
  info.writeUInt32LE(28 + targetBuf.length, 24)
  targetBuf.copy(info, 28)
  fs.writeFileSync(path.join(shortcutDir, 'Custom', 'Custom App.lnk'), Buffer.concat([header, info]))
  const shortcut = await mod.exports.searchFiles(
    { path: os.homedir(), query: 'custom-app.exe' },
    new AbortController().signal,
    false,
    async (file) =>
      path.basename(file).toLowerCase() === 'es.exe'
        ? { code: 1, stdout: '', stderr: 'Everything IPC non attivo' }
        : { code: 0, stdout: '', stderr: '' },
    { drives: [driveD], shortcutDirs: [shortcutDir] }
  )
  assert.equal(shortcut.engine, 'Collegamenti')
  assert.ok(shortcut.results.some((x) => x.toLowerCase() === shortcutTarget.toLowerCase()))
})

test('Lookup del registro dopo indice indisponibile, percorso verificato su disco e nessuna scansione', async () => {
  const methods = []
  const result = await mod.exports.searchFiles(
    { path: 'C:\\', query: 'node.exe' },
    new AbortController().signal,
    true,
    async (file, args, opts) => {
      methods.push(path.basename(file))
      if (file === 'es.exe') return { code: 1, stdout: '', stderr: 'assente' }
      const script = Buffer.from(args.at(-1), 'base64').toString('utf16le')
      assert.match(script, /App Paths/)
      assert.match(script, /Uninstall/)
      assert.doesNotMatch(script, /node\.exe/)
      assert.ok(opts.timeout < 2000)
      return {
        code: 0,
        stdout: '"' + process.execPath + '",0\r\nC:\\inesistente-iris-test\\node.exe\r\n',
        stderr: ''
      }
    }
  )
  assert.deepEqual(methods, ['es.exe', 'powershell.exe'])
  assert.equal(result.engine, 'Registro')
  assert.equal(result.examined, 0)
  assert.deepEqual(
    result.results.map((s) => s.toLowerCase()),
    [process.execPath.toLowerCase()]
  )
})

test('Ricerca generica vuota o con caratteri jolly restituisce subito file reali delle cartelle utente', async (t) => {
  const root = temp(t)
  const desktop = path.join(root, 'Desktop')
  const documents = path.join(root, 'Documents')
  const downloads = path.join(root, 'Downloads')
  for (const dir of [desktop, documents, downloads]) fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(desktop, 'nota.txt'), 'ok')
  fs.writeFileSync(path.join(desktop, 'desktop.ini'), 'skip')
  fs.writeFileSync(path.join(desktop, 'Thumbs.db'), 'skip')
  fs.mkdirSync(path.join(desktop, 'cartella.txt'))
  fs.writeFileSync(path.join(documents, 'foto.jpg'), 'ok')
  fs.writeFileSync(path.join(downloads, 'archivio.txt'), 'ok')
  fs.writeFileSync(path.join(downloads, '.DS_Store'), 'skip')
  const runner = async () => assert.fail('Il percorso rapido non deve usare runner o indice')
  const options = { userDirs: [desktop, documents, downloads], drives: [], shortcutDirs: [] }
  const search = (query, maxResults = 10) =>
    mod.exports.searchFiles(
      { query, maxResults },
      new AbortController().signal,
      false,
      runner,
      options
    )
  let fastest = Infinity
  for (const query of ['', '*', 'casuale', 'un file a caso']) {
    const t0 = performance.now()
    const out = await search(query)
    fastest = Math.min(fastest, performance.now() - t0)
    assert.equal(out.engine, 'Cartelle utente')
    assert.equal(out.query, query.trim().toLowerCase())
    assert.deepEqual(
      out.results.map((x) => path.basename(x)).sort(),
      ['archivio.txt', 'foto.jpg', 'nota.txt']
    )
    assert.equal(out.results.some((x) => /desktop\.ini|thumbs\.db|\.ds_store|cartella\.txt/i.test(x)), false)
    assert.equal(out.limited, true)
    assert.ok(out.examined <= 3)
  }
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now()
    await search('')
    fastest = Math.min(fastest, performance.now() - t0)
  }
  assert.ok(fastest < 15, `Ricerca generica lenta: ${fastest.toFixed(1)} ms`)
  const wildcard = await search('*.txt')
  assert.equal(wildcard.engine, 'Cartelle utente')
  assert.deepEqual(
    wildcard.results.map((x) => path.basename(x)).sort(),
    ['archivio.txt', 'nota.txt']
  )
})

test('Ricerca .exe con percorso esplicito esegue prima percorsi standard, registro e collegamenti', async (t) => {
  const root = temp(t)
  const explicit = path.join(root, 'Scansione')
  const standardExe = path.join(root, 'Program Files', 'mia-app', 'mia-app.exe')
  fs.mkdirSync(explicit, { recursive: true })
  fs.mkdirSync(path.dirname(standardExe), { recursive: true })
  fs.writeFileSync(standardExe, '')
  const calls = []
  const standard = await mod.exports.searchFiles(
    { path: explicit, query: 'mia-app.exe' },
    new AbortController().signal,
    false,
    async (file) => {
      calls.push(path.basename(file).toLowerCase())
      return { code: 0, stdout: '', stderr: '' }
    },
    { drives: [root], shortcutDirs: [], userDirs: [] }
  )
  assert.equal(standard.engine, 'Percorsi standard')
  assert.deepEqual(
    standard.results.map((x) => x.toLowerCase()),
    [standardExe.toLowerCase()]
  )
  assert.equal(calls.length, 0)

  const registryExe = path.join(root, 'Altrove', 'unica.exe')
  fs.mkdirSync(path.dirname(registryExe), { recursive: true })
  fs.writeFileSync(registryExe, '')
  const methods = []
  const registry = await mod.exports.searchFiles(
    { path: explicit, query: 'unica.exe' },
    new AbortController().signal,
    false,
    async (file) => {
      methods.push(path.basename(file).toLowerCase())
      return { code: 0, stdout: registryExe.replaceAll('\\', '/') + '\r\n', stderr: '' }
    },
    { drives: [root], shortcutDirs: [], userDirs: [] }
  )
  assert.equal(registry.engine, 'Registro')
  assert.deepEqual(
    registry.results.map((x) => x.toLowerCase()),
    [registryExe.toLowerCase()]
  )
  assert.deepEqual(methods, ['powershell.exe'])
})

test('Ricerche file e steam non selezionano né eseguono os_watch_rule', async () => {
  const local = new ToolRegistry()
  let invoked = 0
  registerNerves(
    local,
    {
      manage: () => {
        invoked++
        return { ok: true }
      }
    },
    async (name) => name
  )
  const gateway = new ToolGateway(local, {}, Date.now, () => true)
  const names = (text) => mod.exports.desktopToolsFor(local.list(), text).map((tool) => tool.name)
  for (const text of [
    'trova dove ho steam.exe',
    'Trova un file casuale e dimmi il percorso',
    'trova un file a caso'
  ]) {
    assert.equal(names(text).includes('os_watch_rule'), false, text)
    const blocked = await gateway.execute(
      'os_watch_rule',
      { action: 'list' },
      { userText: text, fromModel: true }
    )
    assert.equal(blocked.status, 'blocked', text)
  }
  assert.equal(invoked, 0)
  assert.equal(names('avvisami quando finisce il download').includes('os_watch_rule'), true)
  assert.equal(names('regola file per spostare i pdf').includes('os_watch_rule'), true)
})
