const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http')
const code = require('esbuild').buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: [
      'voice-router','whisper-stt','agent-loop',
      'agent-orchestrator',
      'tools',
      'task-queue',
      'pc-tools',
      'computer-agent',
      'cognitive',
      'logic/memory-store',
      'online',
      'living-memory',
      'telegram-bridge',
      'selfdev',
      'brain-router',
      'model'
    ]
      .map((n) => "export * from './src/main/" + n + "'")
      .join('\n')
  },
  platform: 'node',
  bundle: true,
  external: ['electron'],
  write: false
}).outputFiles[0].text
const mod = { exports: {} }
new Function('module', 'require', code)(mod, (key) => (key === 'electron' ? {} : require(key)))
const {
  ToolRegistry,
  ToolGateway,
  registerPcTools,
  runAgentTask,
  profileFor,
  createDelegator,
  TaskQueue,
  runComputerAgent,
  MemoryStore,
  LivingMemory,
  OnlineChat,
  telegramChat,
  SelfDev,
  BrainPool,
  brainConfig,
  localModelSize,
  withoutObsoleteModel,
  fileSession,
  runModel,
  configureBrains
} = mod.exports
function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-audit-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return root
}
const signal = new AbortController().signal
function gateway(root) {
  const registry = new ToolRegistry()
  registerPcTools(registry)
  return new ToolGateway(registry, { allowedRoots: [root] })
}
test('Memoria persistente: 8B sostituito da 14B, fatto deduplicato, progetti separati', async (t) => {
  const file = path.join(temp(t), 'memory.json')
  const m = new MemoryStore(file)
  const old = await m.remember({ fact: 'Utilizzo un modello locale da 8B' })
  await m.remember({ fact: 'Uso un modello locale da 8B', projectId: 'altro' })
  await m.remember({ fact: 'Ora sono passato a un modello da 14B' })
  await m.remember({ fact: 'Uso un modello locale da 14B' })
  m.upsert({ fact: 'Uso un modello locale da 7B', origin: 'inference' })
  const fresh = new MemoryStore(file)
  const rows = await fresh.hybrid('Quale modello uso?', {}, true)
  assert.equal(rows.length, 1)
  assert.equal(localModelSize(rows[0].fact), 14)
  assert.equal(fresh.list({}, true).find((x) => x.id === old.id).replacedBy, rows[0].id)
  assert.equal(localModelSize(fresh.currentModel({ projectId: 'altro' }).fact), 8)
  assert.equal(localModelSize('Vorrei passare a 32B'), undefined)
  assert.equal(localModelSize('Uso un modello da 7B?'), undefined)
  assert.equal(withoutObsoleteModel('Uso il modello da 8B', 14), false)
})
test('Due agenti con file inizialmente sconosciuto, una sola scrittura effettiva', async (t) => {
  const root = temp(t),
    file = path.join(root, 'report.txt'),
    gw = gateway(root)
  const role = profileFor('File Agent')
  assert.ok(role.tools.includes('pc_write'))
  const agent = (content) =>
    runAgentTask({
      role,
      task: 'salva',
      gateway: gw,
      tools: gw.registry.list(),
      signal,
      maxSteps: 1,
      complete: async (_, __, tools) => ({
        text: tools.length
          ? JSON.stringify({ iris_tool_call: { name: 'pc_write', arguments: { path: file, content } } })
          : 'Fine'
      })
    })
  const runs = await Promise.all([agent('primo'), agent('secondo')])
  assert.equal(runs.filter((r) => r.steps[0]?.status === 'ok').length, 1, JSON.stringify(runs))
  assert.match(runs.find((r) => r.steps[0]?.status !== 'ok').answer, /Conflitto/)
  assert.ok(['primo', 'secondo'].includes(fs.readFileSync(file, 'utf8')))
})
test('Le approvazioni concorrenti non sovrascrivono un file già cambiato', async (t) => {
  const root = temp(t),
    file = path.join(root, 'esistente.txt'),
    gw = gateway(root)
  fs.writeFileSync(file, 'origine')
  const write = (content) =>
    gw.execute('pc_write', { path: file, content, overwrite: true }, { session: fileSession() })
  const a = await write('uno'),
    b = await write('due')
  assert.equal(a.status, 'approval_required')
  assert.equal(b.status, 'approval_required')
  assert.equal((await gw.runApproved(a.approvalId)).result.verified, true)
  assert.match((await gw.runApproved(b.approvalId)).error, /Conflitto/)
  assert.equal(fs.readFileSync(file, 'utf8'), 'uno')
})
test('Dopo l’annullamento il file rimane riservato fino alla fine del runner', async (t) => {
  const root = temp(t),
    file = path.join(root, 'wait.txt'),
    registry = new ToolRegistry()
  let release,
    started = 0
  registry.register({
    name: 'pc_write',
    description: 'aggiornamento',
    category: 'file',
    agent: 'File Agent',
    risk: 'write',
    params: { path: { type: 'string', required: true, description: 'file' } },
    run: async () => {
      if (++started === 1) await new Promise((r) => (release = r))
      return { verified: true }
    }
  })
  const gw = new ToolGateway(registry, { allowedRoots: [root] })
  const c = new AbortController()
  const run = gw.execute('pc_write', { path: file }, { signal: c.signal })
  c.abort()
  assert.equal((await run).status, 'cancelled')
  assert.match((await gw.execute('pc_write', { path: file })).error, /Conflitto/)
  release()
  await new Promise(setImmediate)
  assert.equal((await gw.execute('pc_write', { path: file })).status, 'ok')
})
test('Applicazione non aperta, reale verifica del gateway con processo assente', async (t) => {
  const registry = new ToolRegistry()
  registerPcTools(registry, { openApp: async () => ({ ok: true, pid: 0, process: '' }) })
  const out = await new ToolGateway(registry).execute('pc_open_app', { id: 'inesistente' })
  assert.equal(out.status, 'error')
  assert.match(out.error, /non verificata/)
})
const focus = { pid: 44, handle: '123', displayId: '2', title: 'Editor', modal: false, error: false }
test('Verifica desktop: modale, cambio focus, falso cambiamento, OCR e schermo corretto', async () => {
  for (const mode of ['modal', 'focus', 'noise', 'success', 'ocrFailure', 'wrongDisplay', 'focusDuringOcr']) {
    let input = 0,
      capture = 0,
      changed = false
    const result = await runComputerAgent({
      goal: 'clicca',
      wait: async () => {},
      focus: () => ({
        ...focus,
        modal: mode === 'modal',
        pid: changed || (mode === 'focus' && capture) ? 55 : 44
      }),
      capture: async (id) => {
        assert.equal(id, '2')
        return String(++capture)
      },
      decide: async () =>
        input
          ? { done: true, summary: 'OK' }
          : {
              action: {
                tool: 'pc_click',
                args: {
                  x: 50,
                  y: 60,
                  expectedText: 'Salvato',
                  displayId: mode === 'wrongDisplay' ? '1' : '2'
                }
              }
            },
      execute: async (_, args) => {
        assert.equal(args.displayId, '2')
        assert.ok(!('expectedText' in args))
        input++
        return { status: 'ok', result: { verified: true } }
      },
      ocr: async (s) => {
        if (mode === 'ocrFailure') throw Error('OCR assente')
        changed = mode === 'focusDuringOcr'
        return (changed || mode === 'success') && s === '2' ? 'Salvato' : 'orologio ' + s
      }
    })
    assert.equal(result.ok, mode === 'success', mode)
    if (input) assert.equal(result.history[0].ok, mode === 'success', mode)
    assert.equal(input, ['modal', 'focus', 'wrongDisplay'].includes(mode) ? 0 : 1, mode)
  }
})
test('Ripetizione dello stesso effetto interrotta anche se il modello insiste', async (t) => {
  const root = temp(t),
    file = path.join(root, 'one.txt'),
    gw = gateway(root)
  const role = profileFor('File Agent')
  const result = await runAgentTask({
    role,
    task: 'scrivi',
    gateway: gw,
    tools: gw.registry.list(),
    signal,
    complete: async () => ({
      text: JSON.stringify({
        iris_tool_call: { name: 'pc_write', arguments: { path: file, content: 'test' } }
      })
    })
  })
  assert.equal(result.steps.length, 1)
  assert.equal(fs.readFileSync(file, 'utf8'), 'test')
})

test('Conflitto tra percorsi che passano dalla stessa junction', async (t) => {
  const root = temp(t),
    dir = path.join(root, 'dir'),
    alias = path.join(root, 'alias')
  fs.mkdirSync(dir)
  fs.symlinkSync(dir, alias, 'junction')
  const registry = new ToolRegistry()
  registerPcTools(registry, {})
  const gw = new ToolGateway(registry, { allowedRoots: [root] }, Date.now, () => true)
  const write = (folder) => gw.execute('pc_write', { path: path.join(folder, 'file.txt'), content: 'dato' })
  const [a, b] = await Promise.all([write(dir), write(alias)])
  assert.equal(a.status, 'ok', a.error)
  assert.match(b.error, /Conflitto/)
  assert.equal(fs.readFileSync(path.join(dir, 'file.txt'), 'utf8'), 'dato')
})
test('Delega senza risposta utile non confermata anche con stato completed', async () => {
  const queue = new TaskQueue({ runner: async () => ({ answer: '   ' }) })
  const result = await createDelegator({ queue }).delegate({ goal: 'ORBITA47', role: 'Research Agent' })
  assert.equal(result.verified, false)
  assert.match(result.answer, /Risultato mancante/)
})

test('Modello aggiornato senza rimuovere riferimenti estranei e confronti',()=>{
 assert.equal(localModelSize('Ora sono passato da 8B a 14B'),14)
 assert.equal(localModelSize('Sono passata al 14B'),14)
 assert.equal(withoutObsoleteModel('Progetto aula 8B',14),true)
 assert.equal(withoutObsoleteModel('Modello locale da 8B a 14B',14),true)
})
test('Stop voce annulla la trascrizione e non ripropone il testo Vosk',async()=>{
 let aborted=false
 const r=new mod.exports.VoiceRouter({transcribe:(_,s)=>new Promise(resolve=>s.addEventListener('abort',()=>{aborted=true;resolve('obsoleto')}))})
 r.setMode('command')
 r.addAudio(Buffer.alloc(16000))
 const result=r.finalize({type:'said',text:'vecchio'})
 r.setMode('off')
 assert.equal(aborted,true)
 assert.deepEqual(await result,{type:'empty'})
})
test('SelfDev corregge due file, verifica la copia, ripristina su errore e protegge le modifiche successive',async t=>{
 const root=temp(t),workRoot=temp(t)
 function put(file,value){const f=path.join(root,file);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value)}
 const read=f=>fs.readFileSync(path.join(root,f),'utf8')
 const a='src/main/a.js',b='src/main/b.js'
 put(a,"module.exports=require('./b')+1")
 put(b,'module.exports=2')
 put('package.json','{}')
 put('scripts/build.cjs',"require('../src/main/a');if(process.cwd()==="+JSON.stringify(root)+")throw Error('post-install')")
 put('test/unit.test.cjs',"require('node:assert/strict').equal(require('../src/main/a'),7)")
 const sd=new SelfDev({projectRoot:root,workRoot})
 let count=0
 const p=await sd.improve('modifica src/main/a.js e src/main/b.js',async raw=>{
 const {attempt,feedback}=JSON.parse(raw)
 count++
 if(attempt===2)assert.equal(JSON.parse(feedback).stage,'build')
 return JSON.stringify({edits:[{path:a,before:'+1',after:attempt===1?'+(':'+3'},{path:b,before:'=2',after:'=4'}]})
 })
 assert.equal(count,2)
 assert.equal(p.status,'ready')
 const result=await sd.applyAndVerify(p.id)
 assert.equal(result.rolledBack,true)
 assert.equal(result.verified,false)
 assert.match(read(a),/\+1$/)
 assert.equal(read(b),'module.exports=2')
 await sd.apply(p.id)
 put(b,'module.exports=8')
 const after=new SelfDev({projectRoot:root,workRoot})
 await assert.rejects(after.rollback(p.id),/Conflitto/)
 assert.match(read(a),/\+3$/)
 assert.equal(read(b),'module.exports=8')
})
test('Provider HTTP bloccato ritorna al modello locale senza inventare una risposta',async t=>{
 const server=http.createServer(()=>{})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 t.after(()=>{server.closeAllConnections();server.close()})
 const pool=new BrainPool(async()=>'',fetch,200)
 let reason=''
 const call=pool.turn({mode:'hybrid',providers:[{id:'custom',name:'Locale',enabled:true,model:'local',baseUrl:'http://127.0.0.1:'+server.address().port+'/v1'}]},()=>{},e=>reason=e.message)
 assert.equal(await call([{role:'user',content:'ping'}],[],signal),null)
 assert.match(reason,/timeout|tempo|scadut/i)
})

test('Aggiornamenti parziali del progetto sopravvivono al riavvio e alle deduzioni',()=>{
 const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'iris-state-')),'store.json')
 try {
 const m=new MemoryStore(file)
 const common={projectId:'demo',kind:'project'}
 m.upsert({...common,fact:'Prima fase',checkpoint:{files:'a.js',next:'build'}})
 m.upsert({...common,fact:'Seconda fase',checkpoint:{next:'test'}})
 m.upsert({...common,fact:'Deduzione',origin:'inference',checkpoint:{next:'pubblica'}})
 const rows=new MemoryStore(file).list({projectId:'demo'})
 assert.equal(rows.length,1)
 assert.deepEqual(rows[0].checkpoint,{files:'a.js',next:'test'})
 assert.equal(rows[0].origin,'user')
 } finally {fs.rmSync(path.dirname(file),{recursive:true,force:true})}
})
test('Il verificatore attende entrambi gli agenti paralleli e restituisce un solo esito',async()=>{
 let active=0,peak=0,checks=0
 const queue=new TaskQueue({concurrency:2,runner:async task=>{
 if(task.role==='Verification Agent'){
 checks++
 const results=task.dependsOn.map(id=>queue.get(id).result)
 return {answer:results.join('+')}
 }
 peak=Math.max(peak,++active)
 await new Promise(resolve=>setTimeout(resolve,30))
 active--
 return {answer:task.prompt[0]}
 }})
 const plan=async()=>[{role:'Research Agent',prompt:'A'},{role:'File Agent',prompt:'B'},{role:'Verification Agent',prompt:'controlla'}]
 const result=await createDelegator({queue,plan}).delegate({goal:'unisci'})
 assert.equal(result.answer,'A+B')
 assert.equal(peak,2)
 assert.equal(checks,1)
 assert.throws(()=>queue.add({kind:'write',prompt:'test',dependsOn:Array.from({length:9},(_,i)=>String(i))}),/otto/)
})
test('HTTP 429 con Retry-After evita nuove richieste mentre la quota è sospesa',async()=>{
 let hits=0
 const pool=new BrainPool(async()=>'',async()=>{hits++;return new Response('{}',{status:429,headers:{'Retry-After':'60'}})})
 const cfg={mode:'hybrid',providers:[{id:'custom',enabled:true,model:'test',name:'test',baseUrl:'http://127.0.0.1:9292/v1'}]}
 for(let i=0;i<2;i++){
 let message=''
 const ask=pool.turn(cfg,()=>{},e=>message=e.message)
 assert.equal(await ask([{role:'user',content:'ping'}],[],signal),null)
 assert.match(message,/429/)
 }
 assert.equal(hits,1)
})
test('Cursore e tasti inviati da soli non verificano il risultato sul desktop',async()=>{
 const reg=new ToolRegistry()
 registerPcTools(reg,{input:{click:async()=>({cursor:{x:1,y:2}}),hotkey:async()=>({applied:true,cursor:{x:1,y:2}})}})
 const gw=new ToolGateway(reg)
 const result=await gw.execute('pc_click',{})
 assert.equal(result.status,'ok',result.error)
 assert.equal(result.result.verified,null)
 assert.equal(mod.exports.verificationFailed(result.result),true)
})

test('Nessun successo se il modello non restituisce né testo né strumenti',async t=>{
 const gw=gateway(temp(t))
 await assert.rejects(runAgentTask({role:profileFor('File Agent'),task:'leggi',gateway:gw,tools:gw.registry.list(),signal,complete:async()=>({text:''})}),/Nessun risultato/)
})
