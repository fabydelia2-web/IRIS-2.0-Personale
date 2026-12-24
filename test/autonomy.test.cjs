const test = require('node:test')
const assert = require('node:assert/strict')
const esbuild = require('esbuild')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

function load(entry) {
  const out = esbuild.buildSync({ entryPoints: [entry], bundle: true, format: 'cjs', platform: 'node', write: false })
  const mod = { exports: {} }
  new Function('module', 'exports', 'require', out.outputFiles[0].text)(mod, mod.exports, require)
  return mod.exports
}

test('AutonomyStore conserva identità, metodi, persistenza e handler IPC', () => {
  const { AutonomyStore, registerAutonomyHandlers } = load('src/main/permissions.ts')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-autonomy-'))
  const file = path.join(dir, 'autonomia.json')
  const store = new AutonomyStore((status) => fs.writeFileSync(file, JSON.stringify(status))).load({ active: false })
  assert.ok(store instanceof AutonomyStore)
  assert.equal(typeof store.isActive, 'function')
  assert.equal(typeof store.get, 'function')
  assert.equal(typeof store.set, 'function')
  assert.equal(typeof store.status, 'function')

  const handlers = new Map()
  registerAutonomyHandlers((name, fn) => handlers.set(name, fn), store)
  assert.deepEqual(handlers.get('autonomia-status')(), { active: false, updatedAt: 0 })
  assert.deepEqual(handlers.get('autonomia-set')(true), store.status())
  assert.equal(store.isActive(), true)
  assert.equal(store.get(), true)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).active, true)
  assert.equal(new AutonomyStore().load(JSON.parse(fs.readFileSync(file, 'utf8'))).isActive(), true)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('ToolGateway e runComputerAgent usano AutonomyStore reale per pc_move_mouse', async () => {
  const { AutonomyStore } = load('src/main/permissions.ts')
  const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
  const { registerPcTools } = load('src/main/pc-tools.ts')
  const { runComputerAgent } = load('src/main/computer-agent.ts')
  const store = new AutonomyStore().load({ active: true })
  const registry = new ToolRegistry()
  registerPcTools(registry)
  const gateway = new ToolGateway(registry, {}, undefined, () => store.isActive())

  const result = await runComputerAgent({
    goal: 'Sposta il cursore al centro dello schermo',
    capture: async () => 'schermata-di-test',
    decide: async ({ step }) =>
      step === 1
        ? { done: false, action: { tool: 'pc_move_mouse', args: { x: 500, y: 500 } } }
        : { done: true, summary: 'Cursore posizionato al centro.' },
    execute: (tool, args, signal) => gateway.execute(tool, args, { signal }),
    stepDelayMs: 500
  })

  assert.equal(result.done, true)
  assert.equal(result.history[0].tool, 'pc_move_mouse')
  assert.doesNotMatch(result.history[0].result, /TypeError: .* is not a function/)
  assert.ok(result.history[0].result)
})
