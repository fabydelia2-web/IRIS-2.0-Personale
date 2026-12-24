// Blocco 2 (3.1.1): agenti con strumenti reali, delega automatica dalla chat,
// ricerca web automatica senza conferme inutili.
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

function temp(t, name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'iris-' + name + '-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('Research Agent esegue scansione reale e ricerca web via ToolGateway senza risposte cieche', async (t) => {
  const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
  const { registerPcTools } = load('src/main/pc-tools.ts')
  const { registerWebTools } = load('src/main/web-tools.ts')
  const { profileFor } = load('src/main/cognitive.ts')
  const { runAgentTask } = load('src/main/agent-loop.ts')

  const dir = temp(t, 'research')
  const expected = 'rapporto-ricerca-unicorno.txt'
  fs.writeFileSync(path.join(dir, expected), 'contenuto locale reale')
  const html =
    '<!DOCTYPE html><html><body>' +
    '<a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fesempio.test%2Fastro">Astronomia reale &amp; stelle</a>' +
    '<a class="result__snippet" href="https://esempio.test/astro">Scopri <b>astronomia</b> e stelle.</a>' +
    '</body></html>'
  let fetched = ''
  const registry = new ToolRegistry()
  registerPcTools(registry, { workspace: dir })
  registerWebTools(registry, {
    fetchImpl: async (url) => {
      fetched = String(url)
      return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } })
    }
  })
  const gateway = new ToolGateway(registry, {
    allowedRoots: [dir],
    sourceRoot: path.join(dir, 'progetto')
  })
  const role = profileFor('Research Agent')
  const tools = registry.list().filter((tool) => role.tools.includes(tool.name))
  assert.ok(tools.some((tool) => tool.name === 'pc_search'))
  assert.ok(tools.some((tool) => tool.name === 'web_lookup'))
  let round = 0
  const offered = []
  const result = await runAgentTask({
    role,
    task: 'Cerca il file locale unicorno e fonti web su astronomia.',
    tools,
    gateway,
    signal: new AbortController().signal,
    complete: async (_roleName, messages, available) => {
      offered.push(available.map((x) => x.name))
      round++
      if (round === 1)
        return {
          text: JSON.stringify({ iris_tool_call: { name: 'pc_search', arguments: { path: dir, query: 'unicorno' } } }),
          model: 'fake-research'
        }
      if (round === 2)
        return {
          text: '',
          toolCalls: [
            { id: 'call-1', type: 'function', function: { name: 'web_lookup', arguments: { query: 'astronomia' } } }
          ],
          model: 'fake-research'
        }
      const results = messages
        .filter((m) => m.role === 'user' && String(m.content).startsWith('Risultato dello strumento'))
        .map((m) => m.content)
      return {
        text: 'Dati verificati: ' + results.join(' | ').slice(0, 1400),
        model: 'fake-research'
      }
    }
  })
  assert.equal(result.paused, undefined)
  assert.deepEqual(result.steps.map((s) => s.tool), ['pc_search', 'web_lookup'])
  assert.ok(result.steps.every((s) => s.status === 'ok'))
  assert.match(result.answer, new RegExp(expected))
  assert.match(result.answer, /Astronomia reale/)
  assert.doesNotMatch(result.answer, /non ho accesso|nessun dato disponibile/i)
  assert.ok(fetched.startsWith('https://html.duckduckgo.com/html/?q=astronomia'))
  assert.equal(result.model, 'fake-research')
  assert.ok(result.evidence.length >= 2 && result.evidence.every((e) => e.kind === 'verified'))
  assert.ok(gateway.listOperations().some((o) => o.tool === 'pc_search' && o.status === 'ok'))
  assert.ok(gateway.listOperations().some((o) => o.tool === 'web_lookup' && o.status === 'ok'))
})

test('Delega automatica dalla chat principale a un agente in background con esito in chat', async (t) => {
  const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
  const { registerPcTools } = load('src/main/pc-tools.ts')
  const { AGENT_PROFILES, profileFor } = load('src/main/cognitive.ts')
  const { runAgentTask, delegateToolSummary, DELEGATE_TOOL_NAME } = load('src/main/agent-loop.ts')
  const { createDelegator } = load('src/main/agent-orchestrator.ts')
  const { TaskQueue } = load('src/main/task-queue.ts')

  const dir = temp(t, 'delegate')
  const expected = 'delega-unicorno.txt'
  fs.writeFileSync(path.join(dir, expected), 'contenuto per la delega')
  const registry = new ToolRegistry()
  registerPcTools(registry, { workspace: dir })
  const gateway = new ToolGateway(registry, { allowedRoots: [dir], sourceRoot: path.join(dir, 'progetto') })
  const agentCalls = []
  const agentComplete = async (_roleName, messages, tools) => {
    agentCalls.push(tools.map((x) => x.name))
    if (agentCalls.length === 1)
      return {
        text: JSON.stringify({ iris_tool_call: { name: 'pc_search', arguments: { path: dir, query: 'unicorno' } } }),
        model: 'fake-agent'
      }
    const data =
      messages
        .filter((m) => m.role === 'user' && String(m.content).startsWith('Risultato dello strumento'))
        .at(-1)?.content || ''
    return { text: 'Esito agente: ' + data.slice(0, 700), model: 'fake-agent' }
  }
  const queue = new TaskQueue({
    concurrency: 1,
    runner: async (task, signal, progress) => {
      const profile = profileFor(task.role)
      const tools = registry.list().filter((tool) => profile.tools.includes(tool.name))
      const run = await runAgentTask({
        role: profile,
        task: task.prompt,
        tools,
        gateway,
        complete: agentComplete,
        signal,
        progress
      })
      return {
        answer: run.answer,
        resultMeta: { agent: profile.name, completedAt: Date.now(), evidence: run.evidence }
      }
    }
  })
  const delegator = createDelegator({
    queue,
    plan: async (goal) => [{ role: 'Research Agent', prompt: goal }]
  })
  let delegated = null
  let toolCalls = 0
  const chatPayloads = []
  const model = load('src/main/model.ts', {
    require: (id) => (id === 'node:fs' ? { ...fs, existsSync: () => false } : undefined),
    fetch: async (url, init) => {
      if (String(url).endsWith('/api/tags'))
        return Response.json({ models: [{ name: 'qwen3:8b' }] })
      if (String(url).endsWith('/api/show')) return Response.json({})
      if (String(url).endsWith('/models')) return Response.json({ data: [] })
      chatPayloads.push(JSON.parse(init.body))
      if (chatPayloads.length === 1) {
        return new Response(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                iris_tool_call: { name: DELEGATE_TOOL_NAME, arguments: { goal: 'Trova il file ' + expected } }
              })
            },
            done: true
          }) + '\n'
        )
      }
      return new Response(
        JSON.stringify({
          message: {
            content: 'Risposta in chat: ' + (delegated?.answer || 'nessun esito').slice(0, 600)
          },
          done: true
        }) + '\n'
      )
    }
  })
  try {
    const availableTools = [
      ...registry.list(),
      delegateToolSummary(AGENT_PROFILES.map((p) => p.name))
    ]
    const result = await model.runModel(
      { text: 'Trova il file delegato e riferisci in chat.', context: [], availableTools },
      () => {},
      async (name, args, signal) => {
        toolCalls++
        assert.equal(name, DELEGATE_TOOL_NAME)
        delegated = await delegator.delegate(args, { signal })
        return {
          status: 'ok',
          result: delegated,
          assessment: { risk: 'ordinary', categories: [], reasons: [], what: name, why: '', consequences: '' }
        }
      }
    )
    assert.equal(toolCalls, 1)
    assert.ok(delegated)
    assert.equal(delegated.paused, false)
    assert.equal(delegated.tasks.length, 1)
    assert.equal(delegated.tasks[0].role, 'Research Agent')
    assert.equal(delegated.tasks[0].status, 'completed')
    assert.match(delegated.tasks[0].result, new RegExp(expected))
    assert.equal(agentCalls.length, 2)
    assert.match(result.text, /Risposta in chat:/)
    assert.match(result.text, new RegExp(expected))
    assert.equal(chatPayloads.length, 2)
    assert.ok(chatPayloads[0].tools.some(tool => tool.function.name === DELEGATE_TOOL_NAME))
    assert.doesNotMatch(chatPayloads[0].messages[0].content, /agent_orchestrate/)
  } finally {
    model.closeModel()
    queue.cancelAll()
  }
})

test('Ricerca web automatica senza conferma anche proposta dal modello; conferme solo per operazioni rischiose', async () => {
  const { ToolRegistry, ToolGateway } = load('src/main/tools.ts')
  const { assessRequest } = load('src/main/permissions.ts')
  const base = { allowedRoots: ['C:\\IRIS'], sourceRoot: 'C:\\Progetto' }
  assert.equal(assessRequest({ tool: 'web_search', args: { query: 'astronomia' } }, base).risk, 'ordinary')
  assert.equal(assessRequest({ tool: 'web_lookup', args: { query: 'astronomia' } }, base).risk, 'ordinary')
  assert.equal(
    assessRequest({ tool: 'pc_write', args: { path: 'C:\\IRIS\\Attivita\\report.md', content: '# Report' } }, base)
      .risk,
    'ordinary'
  )
  assert.equal(assessRequest({ tool: 'pc_delete', args: { path: 'C:\\IRIS\\Attivita\\report.md' } }, base).risk, 'confirm')
  assert.equal(assessRequest({ tool: 'pc_kill', args: { pid: 123 } }, base).risk, 'confirm')
  assert.equal(
    assessRequest({ tool: 'pc_terminal', args: { command: 'Remove-Item C:\\IRIS\\x' } }, base).risk,
    'confirm'
  )
  assert.equal(
    assessRequest(
      { tool: 'pc_write', args: { path: 'C:\\Progetto\\src\\main\\index.ts', content: 'x' } },
      { allowedRoots: ['C:\\IRIS', 'C:\\Progetto'], sourceRoot: 'C:\\Progetto' }
    ).risk,
    'confirm'
  )

  let opened = ''
  const registry = new ToolRegistry()
  registry.register({
    name: 'web_search',
    description: 'Apre una ricerca in Google',
    category: 'network',
    agent: 'Research Agent',
    params: { query: { type: 'string', description: 'Query', required: true } },
    async run(args) {
      opened = args.query
      return { opened: true }
    }
  })
  const gateway = new ToolGateway(registry, {
    approve: async () => {
      throw Error('La ricerca web non deve chiedere conferma.')
    }
  })
  let webFetched = ''
  const { registerWebTools } = load('src/main/web-tools.ts')
  registerWebTools(registry, {
    fetchImpl: async (url) => {
      webFetched = String(url)
      return new Response(
        '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fesempio.test%2Fstelle">Stelle e astronomia</a>' +
          '<div class="result__snippet">Guida reale alle stelle.</div>',
        { status: 200, headers: { 'Content-Type': 'text/html' } }
      )
    }
  })
  const web = await gateway.execute(
    'web_lookup',
    { query: 'astronomia' },
    { fromModel: true, userText: 'Cerca sul web astronomia' }
  )
  assert.equal(web.status, 'ok')
  assert.equal(web.approvalId, undefined)
  assert.match(webFetched, /html\.duckduckgo\.com\/html\/\?q=astronomia/)
  assert.equal(web.result.results[0].url, 'https://esempio.test/stelle')
  const out = await gateway.execute(
    'web_search',
    { query: 'astronomia' },
    { fromModel: true, userText: 'Cerca sul web astronomia' }
  )
  assert.equal(out.status, 'ok')
  assert.equal(out.approvalId, undefined)
  assert.equal(opened, 'astronomia')
})
