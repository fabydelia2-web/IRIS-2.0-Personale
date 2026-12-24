const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const http = require('node:http')
const Module = require('node:module')
const mod = new Module(path.resolve('dist/nerves-test.cjs'))
mod.filename = mod.id
mod._compile(
  require('esbuild').buildSync({
    stdin: {
      contents: ['tools', 'os-nervous-system', 'context-watcher']
        .map((n) => "export * from './src/main/" + n + "'")
        .join('\n'),
      resolveDir: process.cwd()
    },
    bundle: true,
    platform: 'node',
    write: false
  }).outputFiles[0].text,
  mod.id
)
const { ToolRegistry, ToolGateway, bridge, registerNerves, Watchers, explicitInput } = mod.exports
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-nerves-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
function setup() {
  const registry = new ToolRegistry(),
    calls = []
  let autonomous = false
  registerNerves(registry, { manage: (a) => a }, async (tool, args) => {
    calls.push({ tool, args })
    return tool.startsWith('bg_') ? [{}] : true
  })
  const gateway = new ToolGateway(registry, {}, Date.now, () => autonomous)
  return { registry, gateway, calls, enable: () => (autonomous = true) }
}
test('14 strumenti, azioni ordinarie senza conferma dal modello', async () => {
  const { registry, gateway } = setup()
  assert.equal(registry.list().length, 14)
  for (const tool of registry.list()) {
    const args =
      {
        os_power: { action: 'lock' },
        os_media_key: { action: 'mute' },
        os_watch_rule: { action: 'list' },
        os_ui_type: { text: 'è' }
      }[tool.name] || {}
    const result = await gateway.execute(tool.name, args, { fromModel: true })
    assert.equal(result.status, 'ok', tool.name + ' ' + result.error)
  }
})
test('energia simulata, anteprima, conferma monouso, autonomia e convalida', async () => {
  const { gateway, calls, enable } = setup()
  const run = (action, options = {}) =>
    gateway.execute('os_power', { action }, { fromModel: true, ...options })
  assert.equal((await run('shutdown', { dryRun: true })).status, 'dry_run')
  assert.equal((await run('bogus')).status, 'error')
  for (const action of ['sleep', 'restart', 'shutdown']) {
    const pending = await run(action)
    assert.equal(pending.status, 'approval_required')
    assert.equal(calls.length, 0)
    gateway.reject(pending.approvalId)
    assert.notEqual((await gateway.runApproved(pending.approvalId)).status, 'ok')
  }
  enable()
  assert.equal((await run('restart')).status, 'ok')
  assert.deepEqual(calls, [{ tool: 'os_power', args: { action: 'restart' } }])
})
test('nessun input fisico implicito anche con autonomia', async () => {
  const { registry, gateway, enable } = setup()
  enable()
  registry.register({
    name: 'pc_click',
    category: 'system',
    description: 'mock',
    agent: 'PC',
    params: {},
    run: async () => true
  })
  assert.equal(
    (await gateway.execute('pc_click', {}, { fromModel: true, userText: 'clicca in background' })).status,
    'blocked'
  )
  assert.equal(explicitInput('usa il mouse per aprire il menu'), true)
  assert.equal(explicitInput('senza mouse in secondo piano'), false)
  assert.doesNotMatch(
    fs.readFileSync('scripts/os_bridge.py', 'utf8'),
    /SetCursorPos|SendInput|mouse_event|keybd_event/
  )
})
test('persistenza, soglia con riarmo e promemoria singolo', async (t) => {
  const file = path.join(temp(t), 'watchers.json'),
    events = [],
    powers = []
  const metrics = { temperature: 73 }
  const make = () =>
    new Watchers(
      file,
      (x) => events.push(x),
      (x) => powers.push(x),
      async () => metrics
    )
  let w = make()
  const rule = w.manage({
    action: 'add',
    kind: 'resource',
    metric: 'temperature',
    threshold: 70
  })
  const alarm = w.manage({
    action: 'add',
    kind: 'schedule',
    seconds: 10,
    once: true,
    effect: 'shutdown'
  })
  w = make()
  assert.equal(w.manage({ action: 'list' }).length, 2)
  await w.tick(alarm.next)
  await w.tick(alarm.next + 1)
  assert.equal(events.length, 2)
  metrics.temperature = 40
  await w.tick()
  metrics.temperature = 80
  await w.tick()
  assert.equal(events.length, 3)
  assert.deepEqual(powers, ['shutdown'])
  w.manage({ action: 'delete', id: rule.id })
  assert.deepEqual(make().rules, [])
})
test('rete inattiva dopo traffico e fine processo', async (t) => {
  const metrics = { time: 1, received: 1, processes: [] },
    events = []
  const w = new Watchers(
    path.join(temp(t), 'rules.json'),
    (x) => events.push(x),
    assert.fail,
    async () => ({ ...metrics })
  )
  w.manage({ action: 'add', kind: 'network', threshold: 100, seconds: 2 })
  w.manage({ action: 'add', kind: 'process', process: 'steam.exe' })
  await w.tick(1000)
  Object.assign(metrics, { time: 2, received: 500, processes: ['Steam.exe'] })
  await w.tick(2000)
  assert.equal(events.length, 0)
  Object.assign(metrics, { time: 3, processes: [] })
  await w.tick(3000)
  assert.equal(events.length, 1)
  metrics.time = 4
  await w.tick(4000)
  assert.equal(events.length, 2)
})
test('file nuovi e stabili, mai sovrascrivere', async (t) => {
  const folder = temp(t),
    destination = path.join(folder, 'out')
  const second = process.env.IRIS_SAFE_TESTS ? 'b.txt' : 'b.zip'
  const entries = { 'a.stl': '1', [second]: '1' }
  const w = new Watchers(
    path.join(folder, 'rules.json'),
    () => {},
    assert.fail,
    async () => ({ [folder]: entries })
  )
  w.manage({
    action: 'add',
    kind: 'file',
    folder,
    destination,
    extensions: '.stl,' + path.extname(second)
  })
  fs.mkdirSync(destination)
  for (const f in entries) fs.writeFileSync(path.join(folder, f), 'new')
  fs.writeFileSync(path.join(destination, second), 'old')
  await w.scan()
  assert.ok(fs.existsSync(path.join(folder, 'a.stl')))
  await w.scan()
  assert.equal(fs.readFileSync(path.join(destination, 'a.stl'), 'utf8'), 'new')
  assert.equal(fs.existsSync(path.join(folder, 'a.stl')), false)
  assert.equal(fs.readFileSync(path.join(destination, second), 'utf8'), 'old')
  assert.ok(fs.existsSync(path.join(folder, second)))
})
test('preload e handler IPC coincidono', () => {
  const allowed = fs
    .readFileSync('src/preload.cjs', 'utf8')
    .match(/'([^']+)'\.split/)[1]
    .split(' ')
  const registered = fs
    .readdirSync('src/main', { recursive: true })
    .filter((x) => x.endsWith('.ts'))
    .flatMap((x) =>
      [...fs.readFileSync(path.join('src/main', x), 'utf8').matchAll(/\bhandle\(\s*'([^']+)'/g)].map(
        (m) => m[1]
      )
    )
  assert.deepEqual(registered.sort(), allowed.sort())
  assert.equal(new Set(allowed).size, allowed.length)
})
test(
  'bridge reale Windows in sola lettura e annullamento',
  { skip: process.platform !== 'win32' },
  async () => {
    const result = await bridge('os_window_control', { action: 'list' })
    assert.ok(result.monitors.length)
    assert.ok(result.windows.every((x) => x.hwnd && x.pid && x.monitor))
    const controller = new AbortController()
    const waiting = bridge('files', { folders: [] }, controller.signal)
    controller.abort()
    await assert.rejects(waiting, /interrotto/)
  }
)
test('Chromium headless parallelo, compila, clicca, estrae', { timeout: 35000 }, async (t) => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(
      "<input><button onclick=\"document.querySelector('p').textContent=document.querySelector('input').value\">OK</button><p></p>"
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port
  const tasks = ['IRIS', 'città'].map((text) => ({
    url,
    steps: [
      { action: 'fill', selector: 'input', text },
      { action: 'click', selector: 'button' },
      { action: 'extract', selector: 'p' }
    ]
  }))
  const result = await bridge('bg_web_task', { tasks }, undefined, 30000)
  assert.deepEqual(
    result.map((x) => x.error || x.text),
    ['IRIS', 'città']
  )
})

test('Tray, uscita, Alt+Space, isolamento HUD e avvio automatico simulato', () => {
  const { EventEmitter } = require('node:events')
  const app = new EventEmitter(),
    ipcMain = new EventEmitter()
  let tray,
    hud,
    toggle,
    login,
    unregistered,
    autonomy = false,
    stopped = false
  app.getAppPath = () => process.cwd()
  app.getLoginItemSettings = () => login || { openAtLogin: false }
  app.setLoginItemSettings = (x) => (login = x)
  app.quit = () => app.emit('before-quit')
  class Tray extends EventEmitter {
    constructor() {
      super()
      tray = this
    }
    setContextMenu(items) {
      this.items = items
    }
    setToolTip() {}
    destroy() {
      this.destroyed = true
    }
  }
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      hud = this
      this.options = options
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: {},
        setWindowOpenHandler() {},
        send() {}
      })
    }
    loadFile(file) {
      this.webContents.mainFrame.url = require('node:url').pathToFileURL(file).href
    }
    setAlwaysOnTop() {}
    setPosition() {}
    isFocused() {
      return false
    }
    isVisible() {
      return this.visible
    }
    isDestroyed() {
      return false
    }
    show() {
      this.visible = true
    }
    hide() {
      this.visible = false
    }
    focus() {}
  }
  const win = new BrowserWindow({})
  const mocks = {
    app,
    ipcMain,
    Tray,
    BrowserWindow,
    Menu: { buildFromTemplate: (x) => x },
    globalShortcut: {
      register: (key, cb) => {
        assert.equal(key, 'Alt+Space')
        toggle = cb
        return true
      },
      unregister: (key) => (unregistered = key)
    },
    screen: {
      getCursorScreenPoint: () => ({}),
      getDisplayNearestPoint: () => ({
        workArea: { x: 0, y: 0, width: 1280, height: 720 }
      })
    }
  }
  const daemon = new Module(path.resolve('dist/daemon-test.cjs'))
  daemon.require = (name) => (name === 'electron' ? mocks : require(name))
  daemon._compile(
    require('esbuild').buildSync({
      entryPoints: ['src/main/daemon.ts'],
      bundle: true,
      external: ['electron', 'koffi'],
      platform: 'node',
      write: false
    }).outputFiles[0].text,
    daemon.id
  )
  daemon.exports.resident(
    win,
    { isActive: () => autonomy, set: (v) => (autonomy = v) },
    () => {},
    () => (stopped = true)
  )
  let prevented = false
  win.emit('close', { preventDefault: () => (prevented = true) })
  assert.ok(prevented && !win.visible)
  assert.ok(
    hud.options.transparent && hud.options.skipTaskbar && hud.options.alwaysOnTop && !hud.options.frame
  )
  toggle()
  assert.ok(hud.visible)
  ipcMain.emit('hud-control', { sender: win.webContents }, 'stop')
  assert.ok(!stopped)
  ipcMain.emit('hud-control', { sender: hud.webContents, senderFrame: hud.webContents.mainFrame }, 'stop')
  assert.ok(stopped && !hud.visible)
  const item = (name) => tray.items.find((i) => i.label?.startsWith(name))
  item('Autonomia').click({ checked: true })
  assert.ok(autonomy)
  item('Avvio').click({ checked: true })
  assert.ok(login.openAtLogin && login.args.includes('--iris-tray'))
  item('Avvio').click({ checked: false })
  assert.ok(!login.openAtLogin)
  item('Esci').click()
  assert.equal(unregistered, 'Alt+Space')
  assert.ok(tray.destroyed)
  win.emit('close', { preventDefault: assert.fail })
})

test(
  'Electron nascosto: preload HUD isolato, invio e stop senza input fisico',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const dir = temp(t)
    const entry = path.join(dir, 'check.cjs')
    const dist = path.resolve('dist')
    fs.writeFileSync(
      entry,
      String.raw`
 const {app,BrowserWindow,ipcMain}=require('electron')
 const path=require('node:path')
 app.setPath('userData',__dirname)
 app.disableHardwareAcceleration()
 app.whenReady().then(async()=>{
 const dist=process.env.IRIS_CHECK_DIST
 const w=new BrowserWindow({show:false,webPreferences:{preload:path.join(dist,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
 const ops=[]
 ipcMain.on('hud-control',(e,op,text)=>ops.push([op,text]))
 await w.loadFile(path.join(dist,'hud.html'))
 const ok=await w.webContents.executeJavaScript("(()=>{ if(!window.hud||window.iris||window.electron)return false;document.querySelector('input').value='prova';document.querySelector('form').requestSubmit();document.querySelector('#stop').click();return true})()")
 setTimeout(()=>app.exit(ok&&ops[0]?.[0]==='submit'&&ops[0]?.[1]==='prova'&&ops[1]?.[0]==='stop'?0:2),150)
 }).catch(e=>{console.error(e);app.exit(3)})
 `
    )
    const env = { ...process.env, IRIS_CHECK_DIST: dist }
    delete env.ELECTRON_RUN_AS_NODE
    await require('node:util').promisify(require('node:child_process').execFile)(
      require('electron'),
      [entry],
      { env, windowsHide: true, timeout: 18000 }
    )
  }
)

test('watchdog reale in una cartella temporanea', { skip: process.platform !== 'win32' }, async (t) => {
  const folder = temp(t)
  fs.writeFileSync(path.join(folder, 'modello.3mf'), 'fixture')
  const result = await bridge('files', { folders: [folder], pending: true })
  assert.match(result[folder]['modello.3mf'], /^7:/)
})
test('un errore di telemetria non scatta come uscita processo e non blocca le scadenze', async (t) => {
  const seen = []
  let error = false
  const w = new Watchers(
    path.join(temp(t), 'rules.json'),
    (x) => seen.push(x),
    assert.fail,
    async () => {
      if (error) throw Error('offline')
      return { processes: ['test.exe'] }
    }
  )
  w.manage({ action: 'add', kind: 'process', process: 'test.exe', effect: 'shutdown' })
  const r = w.manage({ action: 'add', kind: 'schedule', once: true, seconds: 10, message: 'scadenza' })
  await w.tick(r.next - 2000)
  error = true
  await w.tick(r.next)
  assert.ok(seen.some((x) => x.startsWith('scadenza')))
})
